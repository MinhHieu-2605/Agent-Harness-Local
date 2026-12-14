"""Read-only project helpers for Code Mode Python programs."""

from concurrent.futures import ThreadPoolExecutor
from functools import wraps
from inspect import signature
from io import StringIO
from pathlib import Path
from threading import Lock
import json
import os
import stat
import sys


_WORKSPACE = Path("/workspace")
_TRACE_PATH = Path("/run/apex-runtime/trace.jsonl")
_MAX_RESULTS = 200
_MAX_LINE_LENGTH = 2_000
_MAX_FILE_BYTES = 1024 * 1024
_MAX_SEARCH_FILES = 2_000
_MAX_SEARCH_BYTES = 16 * _MAX_FILE_BYTES
_MAX_PARALLEL_CALLS = 16
_MAX_TRACE_STEPS = 48
_MAX_TRACE_TEXT = 192
_MAX_TRACE_LINE = (1 << 32) - 1


_TRACE_LOCK = Lock()
_TRACE_SEQUENCE = 0


def _trace_sequence():
    global _TRACE_SEQUENCE
    with _TRACE_LOCK:
        if _TRACE_SEQUENCE < _MAX_TRACE_STEPS:
            _TRACE_SEQUENCE += 1
            return _TRACE_SEQUENCE
    return None


def _append_trace(step):
    line = json.dumps(step, ensure_ascii=False, separators=(",", ":")).encode("utf-8") + b"\n"
    with _TRACE_LOCK:
        try:
            descriptor = os.open(_TRACE_PATH, os.O_WRONLY | os.O_APPEND | os.O_NOFOLLOW | os.O_NONBLOCK)
            with os.fdopen(descriptor, "ab") as trace:
                trace.write(line)
        except OSError:
            # The trace is optional and must never affect the operation result.
            pass


def _traced(operation):
    tool = operation.__name__
    parameters = signature(operation)

    @wraps(operation)
    def run(*args, **kwargs):
        sequence = _trace_sequence()
        if sequence is None:
            return operation(*args, **kwargs)

        step = {"sequence": sequence, "tool": tool, "status": "error"}
        try:
            bound = parameters.bind(*args, **kwargs)
        except TypeError:
            # Let the original function raise its normal argument error.
            arguments = {}
        else:
            bound.apply_defaults()
            arguments = bound.arguments
        for field in ("path", "query"):
            value = arguments.get(field)
            if issubclass(type(value), str):
                prefix = str.__getitem__(value, slice(_MAX_TRACE_TEXT))
                step[field] = "".join(character for character in prefix if character.isprintable())

        try:
            result = operation(*args, **kwargs)
            step["status"] = "succeeded"
            step["count"] = len(result)
            if tool == "read_file" and result:
                step["startLine"] = result[0]["line"]
                step["endLine"] = result[-1]["line"]
            return result
        finally:
            if tool == "read_file" and step["status"] == "error":
                for argument, field in (("start_line", "startLine"), ("end_line", "endLine")):
                    value = arguments.get(argument)
                    if type(value) is int and 1 <= value <= _MAX_TRACE_LINE:
                        step[field] = value
            _append_trace(step)

    return run


def _kind(metadata):
    if stat.S_ISDIR(metadata.st_mode):
        return "directory"
    if stat.S_ISREG(metadata.st_mode) and metadata.st_nlink == 1:
        return "file"
    return None


def _project_path(path):
    if not isinstance(path, str) or not path or "\0" in path:
        raise ValueError("Use a project-relative path such as '.' or 'src/main.py'")
    relative = Path(path)
    if relative.is_absolute() or ".." in relative.parts:
        raise ValueError("Use a project-relative path without '..'")

    # The sandbox mounts a private, read-only snapshot at this fixed path.
    target = _WORKSPACE
    kind = _kind(target.lstat())
    for part in relative.parts:
        if kind != "directory":
            raise ValueError("Path must stay within project directories")
        target = target / part
        kind = _kind(target.lstat())
    if kind is None:
        raise ValueError("Only regular project files and directories are available")
    return target, kind


def _positive_int(value, name):
    if type(value) is not int or value < 1:
        raise ValueError(f"{name} must be a positive integer")
    return value


def _entries(directory):
    with os.scandir(directory) as entries:
        ordered = sorted(entries, key=lambda entry: entry.name)
    for entry in ordered:
        metadata = entry.stat(follow_symlinks=False)
        kind = _kind(metadata)
        if kind is not None:
            yield Path(entry.path), kind, metadata.st_size


def _display_path(path):
    return path.relative_to(_WORKSPACE).as_posix()


@_traced
def list_files(path=".", limit=40):
    """List immediate children in name order (up to 200 entries)."""
    limit = min(_positive_int(limit, "limit"), _MAX_RESULTS)
    directory, kind = _project_path(path)
    if kind != "directory":
        raise NotADirectoryError(f"'{path}' is not a directory")
    results = []
    for child, child_kind, _ in _entries(directory):
        results.append({"path": _display_path(child), "kind": child_kind})
        if len(results) == limit:
            break
    return results


def _files_under(path):
    for child, kind, size in _entries(path):
        if kind == "directory":
            yield from _files_under(child)
        else:
            yield child, size


def _read_text_bytes(path):
    descriptor = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(descriptor, "rb") as file:
        metadata = os.fstat(file.fileno())
        if _kind(metadata) != "file":
            raise ValueError("Only regular project files are available")
        if metadata.st_size > _MAX_FILE_BYTES:
            raise ValueError("File exceeds the 1 MiB text limit")
        data = file.read(_MAX_FILE_BYTES + 1)
    if len(data) > _MAX_FILE_BYTES:
        raise ValueError("File exceeds the 1 MiB text limit")
    if b"\0" in data:
        raise ValueError("File must contain UTF-8 text")
    return data


def _read_lines(path):
    data = _read_text_bytes(path)
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise ValueError("File must contain UTF-8 text") from None
    with StringIO(text, newline=None) as lines:
        for line_number, line in enumerate(lines, start=1):
            yield line_number, line.removesuffix("\n")


@_traced
def search_files(query, path=".", limit=12):
    """Find up to 200 literal, case-sensitive matches in files up to 1 MiB.

    A directory search visits up to 2,000 files and reads at most 16 MiB.
    """
    if not isinstance(query, str) or not query:
        raise ValueError("query must be a nonempty string")
    limit = min(_positive_int(limit, "limit"), _MAX_RESULTS)
    target, kind = _project_path(path)
    files = _files_under(target) if kind == "directory" else [(target, target.lstat().st_size)]
    remaining_bytes = _MAX_SEARCH_BYTES
    results = []
    for file_index, (file, size) in enumerate(files, start=1):
        if file_index > _MAX_SEARCH_FILES:
            break
        if size > _MAX_FILE_BYTES or size > remaining_bytes:
            continue
        remaining_bytes -= size
        try:
            for line_number, line in _read_lines(file):
                match = line.find(query)
                if match == -1:
                    continue
                # Keep the match visible in long lines while bounding the result.
                start = min(match, max(len(line) - _MAX_LINE_LENGTH, 0))
                results.append({
                    "path": _display_path(file),
                    "line": line_number,
                    "text": line[start : start + _MAX_LINE_LENGTH],
                })
                if len(results) == limit:
                    return results
        except (OSError, ValueError):
            continue
    return results


@_traced
def read_file(path, start_line=1, end_line=None):
    """Read up to 200 lines from a UTF-8 file no larger than 1 MiB.

    Line offsets are inclusive and 1-based. Each line is clipped to 2,000 characters.
    """
    start_line = _positive_int(start_line, "start_line")
    last_line = start_line + _MAX_RESULTS - 1
    if end_line is not None:
        end_line = _positive_int(end_line, "end_line")
        if end_line < start_line:
            raise ValueError("end_line must be at or after start_line")
        last_line = min(end_line, last_line)
    target, kind = _project_path(path)
    if kind != "file":
        raise IsADirectoryError(f"'{path}' is a directory")
    results = []
    for line_number, line in _read_lines(target):
        if line_number > last_line:
            break
        if line_number >= start_line:
            results.append({"line": line_number, "text": line[:_MAX_LINE_LENGTH]})
    return results


def parallel(*calls):
    """Run up to 16 zero-argument callables concurrently in input order."""
    if len(calls) > _MAX_PARALLEL_CALLS:
        raise ValueError(f"parallel accepts at most {_MAX_PARALLEL_CALLS} callables")
    if any(not callable(call) for call in calls):
        raise TypeError("parallel requires zero-argument callables")
    if not calls:
        return []
    with ThreadPoolExecutor(max_workers=len(calls)) as executor:
        futures = [executor.submit(call) for call in calls]
        return [future.result() for future in futures]


if __name__ == "__main__":
    program = Path(sys.argv[1])
    sys.argv = sys.argv[1:]
    scope = {
        "__name__": "__main__",
        "__file__": str(program),
        "list_files": list_files,
        "search_files": search_files,
        "read_file": read_file,
        "parallel": parallel,
        "ThreadPoolExecutor": ThreadPoolExecutor,
        "print": print,
    }
    try:
        compiled = compile(program.read_bytes(), str(program), "exec")
    except SyntaxError as error:
        location = f" on line {error.lineno}" if error.lineno is not None else ""
        sys.exit(
            f"Python syntax error{location}: {error.msg}. "
            "No code ran. Retry code_mode with valid Python source for read operations. "
            "Use actual line breaks between statements. For writes, call write_file directly."
        )

    try:
        exec(compiled, scope)
    except NameError as error:
        if error.name in ("write_file", "replace_text"):
            sys.exit(
                "Code Mode Python is read-only. No project files were changed. "
                "Call the native write_file tool directly with path and content. "
                "The app applies the chat approval policy."
            )
        if error.name == "create_directory":
            sys.exit(
                "Code Mode Python is read-only. No project folders were changed. "
                "Call the native create_directory tool directly with path and wait for its result."
            )
        raise
    except SystemExit as error:
        if error.code is not None and not (isinstance(error.code, int) and error.code == 0):
            raise
