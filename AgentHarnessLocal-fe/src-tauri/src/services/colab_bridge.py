"""Attach to Google's Colab browser MCP session and report connection events."""
import asyncio
import base64
import contextlib
import json
import re
import os
import sys
import textwrap
import uuid

from colab_mcp.session import ColabProxyClient
from colab_mcp.websocket_server import ColabWebSocketServer


# One kernel executes cells serially. Only submission and polling use the cell lock.
CELL_LOCK = asyncio.Lock()
SUBMIT_LOCK = asyncio.Lock()
REGISTRY = """
_apex_models = dict(globals().get("apex_models", {}))
if not _apex_models and 'model' in globals() and 'tokenizer' in globals():
    _apex_legacy = getattr(getattr(model, 'config', None), '_name_or_path', None)
    if _apex_legacy:
        _apex_models[_apex_legacy] = (model, tokenizer)
_apex_models = {name: pair for name, pair in _apex_models.items()
                if pair[0].device.type == 'cuda' and pair[0].config._name_or_path == name
                and isinstance(name, str) and name in globals().get('APEX_MODEL_IDS', [name])}
"""

TOOL_PARSER = """
import json

def _apex_has_one_tool_call(text):
    if text.lstrip().startswith('<think>'):
        _, end, text = text.partition('</think>')
        if not end:
            return False
    offset = 0
    fence = None
    raw = None
    for line in text.splitlines(keepends=True):
        trimmed = line.lstrip(' ')
        indent = len(line) - len(trimmed)
        if indent < 4 and trimmed and not trimmed.startswith('\t'):
            marker = trimmed[0]
            if marker in ('`', '~'):
                width = len(trimmed) - len(trimmed.lstrip(marker))
                if width >= 3:
                    if fence is None:
                        fence = (marker, width)
                    elif marker == fence[0] and width >= fence[1] and not trimmed[width:].strip():
                        fence = None
            if fence is None and trimmed.startswith('<tool_call>'):
                raw = text[offset + indent + len('<tool_call>'):].lstrip()
                break
        offset += len(line)
    if raw is None:
        return False
    try:
        value, end = json.JSONDecoder().raw_decode(raw)
    except json.JSONDecodeError:
        return False
    return isinstance(value, dict) and raw[end:].strip() == '</tool_call>'

"""

STOP_RULE = """
from transformers import StoppingCriteria

class _ApexStopAfterTool(StoppingCriteria):
    def __init__(self, prompt_length, tokenizer, cancelled):
        self.tokenizer = tokenizer
        self.cancelled = cancelled
        self.prompt_length = prompt_length
        self.closing_tokens = tokenizer.encode('</tool_call>', add_special_tokens=False)

    def __call__(self, input_ids, scores, **kwargs):
        if self.cancelled.is_set():
            return True
        generated = input_ids[0, self.prompt_length:]
        n = len(self.closing_tokens)
        if not n or generated.numel() < n or generated[-n:].tolist() != self.closing_tokens:
            return False
        return _apex_has_one_tool_call(self.tokenizer.decode(generated, skip_special_tokens=True))

"""

GENERATE = """
import base64, json, torch
from transformers import StoppingCriteriaList
_apex_request = json.loads(base64.b64decode(payload))
_apex_prompt = tokenizer.apply_chat_template(_apex_request['messages'], tools=_apex_request.get('tools'), tokenize=False, add_generation_prompt=True, enable_thinking=_apex_request['thinking'])
_apex_inputs = tokenizer(_apex_prompt, return_tensors='pt', add_special_tokens=False).to(model.device)
_apex_length = _apex_inputs['input_ids'].shape[1]
if _apex_length > _apex_request['inputTokens']:
    return 'APEX_COLAB_CONTEXT_LIMIT'
else:
    with torch.inference_mode():
        _apex_output = model.generate(**_apex_inputs, max_new_tokens=_apex_request['outputTokens'], do_sample=False,
                                      stopping_criteria=StoppingCriteriaList([_ApexStopAfterTool(_apex_length, tokenizer, cancelled)]))
    _apex_answer = tokenizer.decode(_apex_output[0][_apex_length:], skip_special_tokens=True)
    _apex_result = 'APEX_COLAB_ANSWER:' + base64.b64encode(_apex_answer.encode()).decode()
    if _apex_request.get("traceDelivery"):
        # A receipt is emitted by the kernel only after generate returned.
        # No system/user text or generated text enters the receipt.
        try:
            import hashlib
            _messages = _apex_request["messages"]
            _system = _messages[0]["content"] if _messages[0]["role"] == "system" else ""
            _names = [t["function"]["name"] for t in _apex_request.get("tools", [])]
            # Compare against a render with no tools. A name quoted in a message
            # cannot by itself confirm that the template included the tool schema.
            _plain = tokenizer.apply_chat_template(_messages, tools=None, tokenize=False,
                        add_generation_prompt=True, enable_thinking=_apex_request["thinking"]) if _names else ""
            _encoded = json.dumps(_apex_request, sort_keys=True, ensure_ascii=False, separators=(',', ':')).encode()
            _receipt = {
                "digest": hashlib.sha256(_encoded).hexdigest(),
                "modelMatches": getattr(getattr(model, "config", None), "_name_or_path", None) == _apex_request["model"],
                "systemInTemplate": bool(_system.strip()) and _system.strip() in _apex_prompt,
                "toolNamesInTemplate": sum(_apex_prompt.count('"' + name + '"') > _plain.count('"' + name + '"') for name in _names),
                "inputTokens": int(_apex_length),
                "outputTokens": int(len(_apex_output[0]) - _apex_length),
            }
            _apex_result += ' APEX_COLAB_RECEIPT:' + base64.b64encode(json.dumps(_receipt).encode()).decode()
        except Exception:
            # Diagnostic failures must never discard a successful generation.
            return _apex_result
    return _apex_result
"""


def emit(event, **fields):
    print(json.dumps({"event": event, **fields}), flush=True)


def selection_source(selection):
    repos = selection["loadModels"]
    formats = selection.get("formats", {})
    lines = ["#@title 3. Choose models", "# Apex Local: choose-models", "MODEL_IDS = ["]
    lines.extend("    " + json.dumps(repo) + "," for repo in repos)
    overrides = {repo: formats[repo] for repo in repos if formats.get(repo, "fp16") != "fp16"}
    lines.extend(["]", "APEX_MODEL_IDS = MODEL_IDS.copy()", "APEX_FORMATS = " + json.dumps(overrides)])
    lines.extend(["if not MODEL_IDS:", '    raise ValueError("Select at least one model.")'])
    return "\n".join(lines)


def result_value(result):
    value = result.structuredContent
    if value is None and len(result.content) == 1:
        value = getattr(result.content[0], "text", None)
    while isinstance(value, dict) and "result" in value:
        value = value["result"]
    if isinstance(value, str):
        try:
            return json.loads(value)
        except ValueError:
            pass
    return value


class SelectionCell:
    """One bridge process owns one notebook. Never address third-party cells by position."""
    def __init__(self):
        self.cell_id = None
        self.source = None
        self.schemas = {}

    async def locate(self, client):
        if not self.schemas:
            self.schemas = {tool.name: tool.inputSchema for tool in await client.list_tools()}
        if "get_cells" not in self.schemas:
            return
        schema = self.schemas["get_cells"]
        args = {k: True for k in ("includeCode", "includeSource", "includeContent") if k in schema["properties"]}
        if not set(schema.get("required", ())) <= args.keys():
            return
        result = await notebook_tool(client, "get_cells", args)
        data = result_value(result)
        if isinstance(data, dict):
            data = data.get("cells")
        if not isinstance(data, list):
            return
        for cell in data:
            if not isinstance(cell, dict):
                continue
            code = cell.get("source") or cell.get("code") or cell.get("content") or ""
            if isinstance(code, list):
                code = "".join(code)
            if not isinstance(code, str) or not code.startswith("#@title 3. Choose models\n"):
                continue
            if "# Apex Local: choose-models" not in code and "APEX_MODEL_IDS" not in code:
                continue
            self.cell_id = cell.get("cellId") or cell.get("id")
            self.source = code
            return

    async def sync(self, client, selection):
        source = selection_source(selection)
        if source == self.source:
            return
        if not self.cell_id:
            await self.locate(client)
        if not self.cell_id:
            # A custom notebook without an Apex cell remains untouched.
            if self.source is None:
                return
            raise ValueError("Missing selection cell ID")
        schema = self.schemas.get("update_cell", {})
        fields = schema.get("properties", {})
        field = next((key for key in ("content", "code", "source", "newContent", "newCode", "newSource", "cellContent", "text") if key in fields), None)
        if not field or "cellId" not in fields:
            raise ValueError("Missing cell editor")
        args = {"cellId": self.cell_id, field: source}
        if "language" in fields:
            args["language"] = "python"
        if "cellType" in schema.get("required", ()):
            args["cellType"] = "code"
        if not set(schema.get("required", ())) <= args.keys():
            raise ValueError("Unexpected cell editor schema")
        await notebook_tool(client, "update_cell", args)
        self.source = source


selection_cell = SelectionCell()


async def seed_notebook(client, notebook, selection=None):
    cells = []
    choice_index = None
    for index, cell in enumerate(notebook["cells"]):
        source = "".join(cell["source"])
        if cell.get("id") == "choose-models":
            choice_index = index
            if selection is not None:
                source = selection_source(selection)
        if cell["cell_type"] == "code":
            cells.append(("add_code_cell", {"cellIndex": index, "language": "python", "code": source}))
        elif cell["cell_type"] == "markdown":
            cells.append(("add_text_cell", {"cellIndex": index, "content": source}))

    # Colab advertises its notebook tools dynamically after the browser connects.
    async with asyncio.timeout(20):
        while True:
            schemas = {tool.name: tool.inputSchema for tool in await client.list_tools()}
            if all(name in schemas for name, _ in cells):
                break
            await asyncio.sleep(0.5)
        for name, arguments in cells:
            schema = schemas[name]
            if not (set(schema.get("required", ())) <= arguments.keys() <= schema.get("properties", {}).keys()):
                raise ValueError("Unexpected Colab notebook tool schema")
        selection_cell.schemas = schemas
        for name, arguments in cells:
            result = await notebook_tool(client, name, arguments)
            if arguments["cellIndex"] == choice_index:
                selection_cell.cell_id = cell_identifier(result_value(result))
                selection_cell.source = arguments["code"]


async def notebook_tool(client, name, arguments):
    result = await client.call_tool_mcp(name, arguments)
    if result.isError:
        raise ValueError("Colab notebook operation failed")
    return result


def cell_identifier(value):
    if isinstance(value, dict):
        return cell_identifier(value.get("newCellId") or value.get("cellId") or value.get("result"))
    if isinstance(value, str):
        try:
            decoded = json.loads(value)
        except ValueError:
            return value.strip()
        if decoded != value:
            return cell_identifier(decoded)
    return None


def submit_code(request, job):
    payload = base64.b64encode(json.dumps(request).encode()).decode()
    repo = request.get("model", "Qwen/Qwen3-1.7B")
    if not re.fullmatch(r"[A-Za-z0-9_][A-Za-z0-9_.-]{0,95}/[A-Za-z0-9_][A-Za-z0-9_.-]{0,95}", repo) or ".." in repo:
        raise ValueError("Unknown Colab model")
    return REGISTRY + f"""
if {repo!r} not in _apex_models:
    print('APEX_COLAB_NEEDS_MODEL')
elif globals().get('_apex_runtime_version') != 3:
    print('APEX_COLAB_SETUP')
else:
    _apex_submit({job!r}, _apex_models[{repo!r}], '{payload}')
"""


def runtime_cells():
    # Install each helper once in a fresh kernel. Later requests carry only their own input.
    yield TOOL_PARSER
    yield STOP_RULE
    yield "def _apex_generate(model, tokenizer, cancelled, payload):\n" + textwrap.indent(GENERATE, "    ")
    yield """
from concurrent.futures import ThreadPoolExecutor
from threading import Event
import time

def _apex_worker(pair, cancelled, payload):
    import torch
    try:
        if cancelled.is_set():
            return 'APEX_COLAB_CANCELLED'
        with torch.cuda.stream(torch.cuda.Stream()):
            return _apex_generate(*pair, cancelled, payload)
    except torch.cuda.OutOfMemoryError:
        return 'APEX_COLAB_OOM'
    except Exception:
        return 'APEX_COLAB_ERROR'

if '_apex_pool' not in globals():
    _apex_pool = ThreadPoolExecutor(max_workers=2)
    _apex_jobs = {}

def _apex_submit(key, pair, payload):
    for _key, (_future, _stop, _created) in list(_apex_jobs.items()):
        if _future.done() and time.monotonic() - _created > 300:
            del _apex_jobs[_key]
    stop = Event()
    future = _apex_pool.submit(_apex_worker, pair, stop, payload)
    _apex_jobs[key] = (future, stop, time.monotonic())
    print('APEX_COLAB_PENDING')

_apex_runtime_version = 3
"""


def poll_code(job):
    return f"""
def _apex_poll(key):
    jobs = globals().get('_apex_jobs', {{}})
    if key not in jobs:
        return 'APEX_COLAB_ERROR'
    if not jobs[key][0].done():
        return 'APEX_COLAB_PENDING'
    return jobs.pop(key)[0].result()
print(_apex_poll({job!r}))
"""


async def run_cell(client, code):
    async with CELL_LOCK:
        return await execute_cell(client, code)


async def execute_cell(client, code):
    cell = await notebook_tool(client, "add_code_cell", {"cellIndex": 0, "language": "python", "code": code})
    cell_id = cell_identifier(cell.structuredContent)
    if not cell_id and len(cell.content) == 1:
        cell_id = cell_identifier(getattr(cell.content[0], "text", ""))
    if not isinstance(cell_id, str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,128}", cell_id):
        raise ValueError("Invalid Colab cell ID")
    try:
        result = await notebook_tool(client, "run_code_cell", {"cellId": cell_id})
        output = " ".join([json.dumps(result.structuredContent), *(
            getattr(item, "text", "") for item in result.content
        )])
        return output
    finally:
        # A cancelled request must not wait for another reply from the same notebook.
        if not asyncio.current_task().cancelling():
            with contextlib.suppress(Exception):
                await notebook_tool(client, "delete_cell", {"cellId": cell_id})


async def check_models(client):
    output = await run_cell(client, REGISTRY + """
print('APEX_COLAB_READY:' + ','.join(_apex_models) if _apex_models else 'APEX_COLAB_NEEDS_MODEL')
""")
    ready = re.search(r"APEX_COLAB_READY(?::([A-Za-z0-9_.,/-]+))?", output)
    if ready:
        return "ready", json.dumps(ready[1].split(",")) if ready[1] else ""
    return ("needsModel" if "APEX_COLAB_NEEDS_MODEL" in output else "error"), ""


async def load_models(client, request):
    # Block submissions through the model swap. Active decoders keep their weights.
    async with SUBMIT_LOCK:
        state = await run_cell(client, """
if any(not job[0].done() for job in globals().get('_apex_jobs', {}).values()):
    print('APEX_COLAB_BUSY')
else:
    import torch
    if torch.cuda.is_available():
        print('APEX_COLAB_GPU')
""")
        if "APEX_COLAB_BUSY" in state:
            _, loaded = await check_models(client)
            return "busy", loaded
        if "APEX_COLAB_GPU" not in state:
            return "setup", ""
        loader, release, load, *setup = request["loadCells"]
        marker = "\nprint('APEX_COLAB_DONE')"
        formats = "APEX_FORMATS = " + repr(request.get("formats", {})) + "\n"
        if setup and "APEX_COLAB_DONE" not in await run_cell(client, formats + setup[0] + marker):
            return "setup", ""
        if "APEX_COLAB_DONE" not in await run_cell(client, loader + marker):
            return "setup", ""
        selection = selection_source(request) + "\n"
        if "APEX_COLAB_DONE" not in await run_cell(client, selection + release + marker):
            return "error", ""
        result = await run_cell(client, load)
        status, models = await check_models(client)
        if status == "needsModel" and "insufficient VRAM" in result:
            return "outOfMemory", ""
        return status, models


async def model_request(client, request, receipt=None):
    if not request:
        return await check_models(client)
    if "syncSelection" in request or "loadModels" in request:
        if client is not None:
            try:
                async with CELL_LOCK:
                    await selection_cell.sync(client, request.get("syncSelection", request))
            except Exception:
                return "syncError", ""
        if "syncSelection" in request:
            return "ready", ""
        return await load_models(client, request)

    job = uuid.uuid4().hex
    code = submit_code(request, job)
    pending = False
    try:
        async with SUBMIT_LOCK:
            pending = True
            output = await run_cell(client, code)
            if "APEX_COLAB_SETUP" in output:
                pending = False
                for setup in runtime_cells():
                    await run_cell(client, setup)
                pending = True
                output = await run_cell(client, code)
        while "APEX_COLAB_PENDING" in output:
            await asyncio.sleep(0.6)
            output = await run_cell(client, poll_code(job))
        pending = False
        answer = re.search(r"APEX_COLAB_ANSWER:([A-Za-z0-9+/=]+)", output)
        if answer:
            proof = re.search(r"APEX_COLAB_RECEIPT:([A-Za-z0-9+/=]+)", output)
            if receipt is not None and proof:
                with contextlib.suppress(ValueError, TypeError):
                    data = json.loads(base64.b64decode(proof[1], validate=True))
                    if isinstance(data, dict):
                        receipt.update(data)
            return "ready", base64.b64decode(answer[1], validate=True).decode()
        for marker, status in [("CONTEXT_LIMIT", "contextLimit"), ("NEEDS_MODEL", "needsModel"),
                               ("OOM", "outOfMemory")]:
            if "APEX_COLAB_" + marker in output:
                return status, ""
        return "error", ""
    finally:
        if pending:
            # Signal only this generation. A different chat may still be decoding.
            with contextlib.suppress(Exception):
                async with asyncio.timeout(3):
                    cancel_code = f"""
def _apex_cancel(key):
    jobs = globals().get('_apex_jobs', {{}})
    entry = jobs.get(key)
    if entry:
        entry[1].set()
        entry[0].cancel()
        entry[0].add_done_callback(lambda _: jobs.pop(key, None))
_apex_cancel({job!r})
"""
                    # Use a fresh task so execute_cell can delete the cancellation cell.
                    await asyncio.create_task(run_cell(client, cancel_code))


async def serve_request(proxy, call):
    receipt = {}
    try:
        async with asyncio.timeout(call["timeoutSeconds"]):
            request = call["request"]
            if isinstance(request, dict) and request.get("traceDelivery"):
                status, answer = await model_request(proxy.client_factory(), request, receipt)
            else:
                status, answer = await model_request(proxy.client_factory(), request)
    except TimeoutError:
        status, answer = "modelTimeout", ""
    except Exception:
        status, answer = "error", ""
    fields = {"id": call["id"]} if "id" in call else {}
    if receipt:
        fields["receipt"] = receipt
    emit("modelResult", **fields, status=status, answer=answer)


async def handle_requests(proxy, reader):
    tasks = {}
    try:
        while proxy.is_connected():
            try:
                line = await asyncio.wait_for(reader.readline(), 0.2)
            except TimeoutError:
                continue
            if not line:
                await asyncio.gather(*tasks.values(), return_exceptions=True)
                return
            call = json.loads(line)
            if "cancel" in call:
                task = tasks.get(call["cancel"])
                if task:
                    task.cancel()
                continue
            key = call.get("id", uuid.uuid4().hex)
            task = asyncio.create_task(serve_request(proxy, call))
            tasks[key] = task
            task.add_done_callback(lambda _, key=key: tasks.pop(key, None))
    finally:
        for task in tasks.values():
            task.cancel()
        await asyncio.gather(*tasks.values(), return_exceptions=True)


async def main():
    notebook = json.loads(sys.argv[1]) if len(sys.argv) > 1 else None
    async with ColabWebSocketServer(host="127.0.0.1") as server:
        async with ColabProxyClient(server) as proxy:
            emit("ready", port=server.port, token=server.token)
            while not proxy.is_connected():
                await asyncio.sleep(0.2)
            emit("connected")
            selection = json.loads(os.environ.get("APEX_NOTEBOOK_SELECTION", "null"))
            if notebook is None and selection is not None:
                # Drive notebooks can contain unrelated cells. Only update a recognized Apex cell.
                with contextlib.suppress(Exception):
                    async with asyncio.timeout(12):
                        await selection_cell.sync(proxy.client_factory(), selection)
            if notebook is not None:
                try:
                    await seed_notebook(proxy.client_factory(), notebook, selection)
                except Exception:
                    emit("notebookError")
                else:
                    emit("notebookReady")
            reader = asyncio.StreamReader(limit=2 * 1024 * 1024)
            await asyncio.get_running_loop().connect_read_pipe(lambda: asyncio.StreamReaderProtocol(reader), sys.stdin)
            await handle_requests(proxy, reader)
            emit("disconnected")


if __name__ == "__main__":
    asyncio.run(main())
