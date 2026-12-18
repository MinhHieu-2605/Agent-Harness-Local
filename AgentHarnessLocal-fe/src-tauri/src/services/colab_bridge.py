"""Attach to Google's Colab browser MCP session and report connection events."""
import asyncio
import base64
import contextlib
import json
import re
import sys

from colab_mcp.session import ColabProxyClient
from colab_mcp.websocket_server import ColabWebSocketServer


MODEL_CONDITION = """
import torch
if ('model' in globals() and 'tokenizer' in globals()
        and model.device.type == 'cuda'
        and model.config._name_or_path == 'Qwen/Qwen3-1.7B'):
"""
GENERATE = """
import base64, json, torch
from transformers import StoppingCriteria, StoppingCriteriaList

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

class _ApexStopAfterTool(StoppingCriteria):
    def __init__(self, prompt_length):
        self.prompt_length = prompt_length
        self.closing_tokens = tokenizer.encode('</tool_call>', add_special_tokens=False)

    def __call__(self, input_ids, scores, **kwargs):
        generated = input_ids[0, self.prompt_length:]
        n = len(self.closing_tokens)
        if not n or generated.numel() < n or generated[-n:].tolist() != self.closing_tokens:
            return False
        return _apex_has_one_tool_call(tokenizer.decode(generated, skip_special_tokens=True))

_apex_request = json.loads(base64.b64decode('{payload}'))
_apex_prompt = tokenizer.apply_chat_template(_apex_request['messages'], tools=_apex_request.get('tools'), tokenize=False, add_generation_prompt=True, enable_thinking=_apex_request['thinking'])
_apex_inputs = tokenizer(_apex_prompt, return_tensors='pt', add_special_tokens=False).to(model.device)
_apex_length = _apex_inputs['input_ids'].shape[1]
if _apex_length > _apex_request['inputTokens']:
    print('APEX_COLAB_CONTEXT_LIMIT')
else:
    with torch.inference_mode():
        _apex_output = model.generate(**_apex_inputs, max_new_tokens=_apex_request['outputTokens'], do_sample=False,
                                      stopping_criteria=StoppingCriteriaList([_ApexStopAfterTool(_apex_length)]))
    _apex_answer = tokenizer.decode(_apex_output[0][_apex_length:], skip_special_tokens=True)
    print('APEX_COLAB_ANSWER:' + base64.b64encode(_apex_answer.encode()).decode())
"""


def emit(event, **fields):
    print(json.dumps({"event": event, **fields}), flush=True)


async def seed_notebook(client, notebook):
    cells = []
    for index, cell in enumerate(notebook["cells"]):
        source = "".join(cell["source"])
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
        for name, arguments in cells:
            await client.call_tool(name, arguments, raise_on_error=True)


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


async def model_request(client, request):
    action = "print('APEX_COLAB_READY')"
    if request:
        payload = base64.b64encode(json.dumps(request).encode()).decode()
        action = GENERATE.format(payload=payload)
    code = MODEL_CONDITION + "\n".join(
        "    " + line if line else line for line in action.splitlines()
    ) + "\nelse:\n    print('APEX_COLAB_NEEDS_MODEL')\n"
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
        answer = re.search(r"APEX_COLAB_ANSWER:([A-Za-z0-9+/=]+)", output)
        if answer:
            return "ready", base64.b64decode(answer[1], validate=True).decode()
        if re.search(r'(?:^|[\s"\\])APEX_COLAB_CONTEXT_LIMIT(?:$|[\s"\\])', output):
            return "contextLimit", ""
        if re.search(r'(?:^|[\s"\\])APEX_COLAB_NEEDS_MODEL(?:$|[\s"\\])', output):
            return "needsModel", ""
        if not request and re.search(r'(?:^|[\s"\\])APEX_COLAB_READY(?:$|[\s"\\])', output):
            return "ready", ""
        return "error", ""
    finally:
        # A cancelled request must not wait for another reply from the same notebook.
        if not asyncio.current_task().cancelling():
            with contextlib.suppress(Exception):
                await notebook_tool(client, "delete_cell", {"cellId": cell_id})


async def wait_for_disconnect(proxy):
    while proxy.is_connected():
        await asyncio.sleep(0.2)


async def run_model_while_connected(proxy, payload):
    request = asyncio.create_task(model_request(proxy.client_factory(), payload))
    disconnected = asyncio.create_task(wait_for_disconnect(proxy))
    try:
        done, _ = await asyncio.wait((request, disconnected), return_when=asyncio.FIRST_COMPLETED)
        return request.result() if request in done else None
    finally:
        request.cancel()
        disconnected.cancel()
        await asyncio.gather(request, disconnected, return_exceptions=True)


async def handle_requests(proxy, reader):
    while proxy.is_connected():
        try:
            line = await asyncio.wait_for(reader.readline(), 0.2)
        except TimeoutError:
            continue
        if not line:
            return
        try:
            call = json.loads(line)
            deadline = asyncio.timeout(call["timeoutSeconds"])
            try:
                async with deadline:
                    result = await run_model_while_connected(proxy, call["request"])
            except TimeoutError:
                if not deadline.expired():
                    raise
                result = "modelTimeout", ""
            if result is None:
                return
        except Exception:
            result = "error", ""
        status, answer = result
        emit("modelResult", status=status, answer=answer)


async def main():
    notebook = json.loads(sys.argv[1]) if len(sys.argv) > 1 else None
    async with ColabWebSocketServer(host="127.0.0.1") as server:
        async with ColabProxyClient(server) as proxy:
            emit("ready", port=server.port, token=server.token)
            while not proxy.is_connected():
                await asyncio.sleep(0.2)
            emit("connected")
            if notebook is not None:
                try:
                    await seed_notebook(proxy.client_factory(), notebook)
                except Exception:
                    emit("notebookError")
                else:
                    emit("notebookReady")
            reader = asyncio.StreamReader(limit=256 * 1024)
            await asyncio.get_running_loop().connect_read_pipe(lambda: asyncio.StreamReaderProtocol(reader), sys.stdin)
            await handle_requests(proxy, reader)
            emit("disconnected")


if __name__ == "__main__":
    asyncio.run(main())
