"""Smoke test the bridge with a simulated Colab browser over the official MCP server."""
import asyncio
import ast
import base64
import json
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
import sys
from unittest.mock import patch

from websockets.asyncio.client import connect


ROOT = Path(__file__).resolve().parents[1]
BRIDGE = ROOT / "src-tauri/src/services/colab_bridge.py"
NOTEBOOK = (ROOT / "src/assets/notebooks/apex-colab-qwen3.ipynb").read_text()
CELL_TOOLS = {
    "add_text_cell": {"cellIndex": "integer", "content": "string"},
    "add_code_cell": {"cellIndex": "integer", "language": "string", "code": "string"},
    "run_code_cell": {"cellId": "string"},
    "delete_cell": {"cellId": "string"},
}


async def smoke(*notebook_args, reject_cell=False, test_model=False):
    worker = await asyncio.create_subprocess_exec(
        sys.executable, "-u", str(BRIDGE), *notebook_args,
        stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE,
    )

    async def event():
        return json.loads(await asyncio.wait_for(worker.stdout.readline(), 15))

    try:
        ready = await event()
        url = f"ws://127.0.0.1:{ready['port']}/?access_token={ready['token']}"
        async with connect(url, origin="https://colab.research.google.com", subprotocols=["mcp"]) as ws:
            async def receive():
                return json.loads(await asyncio.wait_for(ws.recv(), 10))

            async def reply(request, result):
                await ws.send(json.dumps({"jsonrpc": "2.0", "id": request["id"], "result": result}))

            request = await receive()
            assert request["method"] == "initialize"
            await reply(request, {
                "protocolVersion": request["params"]["protocolVersion"],
                "capabilities": {"tools": {}},
                "serverInfo": {"name": "test-colab", "version": "1"},
            })
            assert (await receive())["method"] == "notifications/initialized"
            assert (await event())["event"] == "connected"
            if notebook_args:
                request = await receive()
                assert request["method"] == "tools/list"
                await reply(request, {"tools": [
                    {"name": name, "inputSchema": {
                        "type": "object",
                        "properties": {key: {"type": kind} for key, kind in parameters.items()},
                        "required": list(parameters),
                    }}
                    for name, parameters in CELL_TOOLS.items()
                ]})
                for index, cell in enumerate(json.loads(NOTEBOOK)["cells"]):
                    request = await receive()
                    assert request["method"] == "tools/call"
                    arguments = {"cellIndex": index}
                    content = "".join(cell["source"])
                    if cell["cell_type"] == "code":
                        tool = "add_code_cell"
                        arguments.update(language="python", code=content)
                    else:
                        tool = "add_text_cell"
                        arguments["content"] = content
                    assert request["params"]["name"] == tool
                    assert request["params"]["arguments"] == arguments
                    await reply(request, {
                        "content": [{"type": "text", "text": "failed" if reject_cell else "cell-id"}],
                        "isError": reject_cell,
                    })
                    if reject_cell:
                        break
                assert (await event())["event"] == ("notebookError" if reject_cell else "notebookReady")
            if test_model:
                model_request = {
                    "messages": [{"role": "user", "content": "Chào '\\ Colab"}],
                    "tools": [{"type": "function", "function": {"name": "list_files"}}],
                    "inputTokens": 12288, "outputTokens": 4096, "thinking": True,
                }
                answer = '<tool_call>{"name":"list_files","arguments":{"path":"."}}</tool_call>'
                scenarios = [
                    (None, "APEX_COLAB_NEEDS_MODEL", "needsModel", ""),
                    (None, "APEX_COLAB_READY", "ready", ""),
                    (model_request, "APEX_COLAB_ANSWER:" + base64.b64encode(answer.encode()).decode(), "ready", answer),
                    ({k: v for k, v in model_request.items() if k != "tools"}, "APEX_COLAB_CONTEXT_LIMIT", "contextLimit", ""),
                ]
                for turns, output, state, expected_answer in scenarios:
                    worker.stdin.write(json.dumps({"request": turns, "timeoutSeconds": None}).encode() + b"\n")
                    await worker.stdin.drain()
                    request = await receive()
                    assert request["params"]["name"] == "add_code_cell"
                    program = request["params"]["arguments"]["code"]
                    compile(program, "<colab-cell>", "exec")
                    if turns:
                        payload = base64.b64encode(json.dumps(turns).encode()).decode()
                        assert payload in program
                        assert turns["messages"][0]["content"] not in program
                        assert "tools=_apex_request.get('tools')" in program
                        assert "enable_thinking=_apex_request['thinking']" in program
                        assert "truncation=True" not in program
                        probe = next(node for node in ast.walk(ast.parse(program))
                                     if isinstance(node, ast.FunctionDef) and node.name == "_apex_has_one_tool_call")
                        scope = {"json": json}
                        exec(compile(ast.Module(body=[probe], type_ignores=[]), "<stop-check>", "exec"), scope)
                        complete = scope["_apex_has_one_tool_call"]
                        assert complete(answer)
                        assert complete("<think>Review scope.</think>\n" + answer)
                        assert complete("Check the project first.\n\n" + answer)
                        assert not complete("<think>" + answer)
                        assert not complete("Example: " + answer)
                        assert not complete("Example:\n```xml\n" + answer + "\n```")
                        assert not complete(answer + answer)
                    await reply(request, {"content": [{"type": "text", "text": '{"newCellId":"sample-cell"}'}]})
                    for tool in ("run_code_cell", "delete_cell"):
                        request = await receive()
                        assert request["params"]["name"] == tool
                        assert request["params"]["arguments"] == {"cellId": "sample-cell"}
                        await reply(request, {"content": [{"type": "text", "text": output if tool == "run_code_cell" else "deleted"}]})
                    assert await event() == {"event": "modelResult", "status": state, "answer": expected_answer}
                worker.stdin.write(json.dumps({"request": model_request, "timeoutSeconds": 1}).encode() + b"\n")
                await worker.stdin.drain()
                request = await receive()
                assert request["params"]["name"] == "add_code_cell"
                await reply(request, {"content": [{"type": "text", "text": '{"newCellId":"slow-cell"}'}]})
                request = await receive()
                assert request["params"]["name"] == "run_code_cell"
                assert await event() == {"event": "modelResult", "status": "modelTimeout", "answer": ""}
            try:
                await asyncio.wait_for(ws.recv(), 0.3)
            except TimeoutError:
                pass
            else:
                raise AssertionError("The bridge unexpectedly called another tool")
        assert (await event())["event"] == "disconnected"
        assert await asyncio.wait_for(worker.wait(), 3) == 0
    finally:
        if worker.returncode is None:
            worker.kill()
            await worker.wait()


async def no_deadline_past_120_seconds():
    spec = spec_from_file_location("apex_colab_bridge", BRIDGE)
    bridge = module_from_spec(spec)
    spec.loader.exec_module(bridge)
    reader = asyncio.StreamReader()
    reader.feed_data(b'{"request": null, "timeoutSeconds": null}\n')
    reader.feed_eof()
    started = asyncio.Event()
    release = asyncio.Event()
    events = []

    class Proxy:
        def is_connected(self):
            return True

        def client_factory(self):
            return self

    async def model_request(_client, _payload):
        started.set()
        await release.wait()
        return "ready", "Late model reply"

    loop = asyncio.get_running_loop()
    now = loop.time
    elapsed = 0
    with (patch.object(loop, "time", lambda: now() + elapsed),
          patch.object(bridge, "model_request", model_request),
          patch.object(bridge, "emit", lambda event, **fields: events.append((event, fields)))):
        worker = asyncio.create_task(bridge.handle_requests(Proxy(), reader))
        await started.wait()
        elapsed = 121
        await asyncio.sleep(0.01)
        assert not worker.done()
        assert not events
        release.set()
        await worker
        assert events == [("modelResult", {"status": "ready", "answer": "Late model reply"})]


async def main():
    await no_deadline_past_120_seconds()
    await smoke(NOTEBOOK, test_model=True)
    await smoke(NOTEBOOK, reject_cell=True)
    await smoke()


asyncio.run(main())
print("Colab smoke passed: notebook pairing, deadline preference and model results checked.")
