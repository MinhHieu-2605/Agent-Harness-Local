"""Smoke test the bridge with a simulated Colab browser over the official MCP server."""
import asyncio
import os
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
    "update_cell": {"cellId": "string", "content": "string"},
    "add_text_cell": {"cellIndex": "integer", "content": "string"},
    "add_code_cell": {"cellIndex": "integer", "language": "string", "code": "string"},
    "run_code_cell": {"cellId": "string"},
    "delete_cell": {"cellId": "string"},
}


async def smoke(*notebook_args, reject_cell=False, test_model=False):
    selected = ["Qwen/Qwen3-" + size for size in ["1.7B", "0.6B", "4B", "8B"]]
    worker = await asyncio.create_subprocess_exec(
        sys.executable, "-u", str(BRIDGE), *notebook_args,
        env={**os.environ, "APEX_NOTEBOOK_SELECTION": json.dumps({"loadModels":selected} if notebook_args else None)},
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
                    if cell["id"] == "choose-models":
                        code = request["params"]["arguments"]["code"]
                        kernel = {"APEX_MODEL_IDS":["stale"]}
                        exec(code, kernel)
                        assert kernel["MODEL_IDS"] == selected == kernel["APEX_MODEL_IDS"]
                        assert '# "Qwen/' not in code
                        arguments["code"] = code
                    assert request["params"]["name"] == tool
                    assert request["params"]["arguments"] == arguments
                    await reply(request, {
                        "content": [{"type": "text", "text": "failed" if reject_cell else "cell-" + str(index)}],
                        "isError": reject_cell,
                    })
                    if reject_cell:
                        break
                assert (await event())["event"] == ("notebookError" if reject_cell else "notebookReady")
            if test_model:
                for repos in [selected[:1], [], ["Example/Chat_2-7B"]]:
                    selection = {"loadModels":repos, "formats":{r:"4bit" for r in repos}}
                    worker.stdin.write(json.dumps({"request":{"syncSelection":selection},"timeoutSeconds":5}).encode()+b"\n")
                    await worker.stdin.drain()
                    request = await receive()
                    update = request["params"]
                    assert update["name"] == "update_cell" and update["arguments"]["cellId"] == "cell-2"
                    kernel = {"APEX_MODEL_IDS":selected}
                    try:
                        exec(update["arguments"]["content"],kernel)
                    except ValueError:
                        assert not repos
                    assert kernel["MODEL_IDS"] == kernel["APEX_MODEL_IDS"] == repos
                    assert kernel["APEX_FORMATS"] == selection["formats"]
                    await reply(request, {"content":[]})
                    assert (await event())["status"] == "ready"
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
                        assert "def _apex_generate" not in program
                    if turns is model_request:
                        helpers = ""
                        for n in range(5):
                            await reply(request, {"content": [{"type":"text","text":"sample-cell"}]})
                            run = await receive()
                            assert run["params"]["name"] == "run_code_cell"
                            text = "APEX_COLAB_SETUP" if n == 0 else ""
                            await reply(run, {"content":[{"type":"text","text":text}]})
                            delete = await receive()
                            assert delete["params"]["name"] == "delete_cell"
                            await reply(delete, {"content":[]})
                            request = await receive()
                            code = request["params"]["arguments"]["code"]
                            compile(code, "<runtime-cell>", "exec")
                            if n < 4:
                                helpers += code + "\n"
                            else:
                                assert code == program
                        assert "tools=_apex_request.get('tools')" in helpers
                        assert "enable_thinking=_apex_request['thinking']" in helpers
                        assert "truncation=True" not in helpers
                        probe = next(node for node in ast.walk(ast.parse(helpers))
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
                # A timeout during submission must also signal the remote job.
                cancel = await receive()
                assert "_apex_cancel" in cancel["params"]["arguments"]["code"]
                await reply(cancel, {"content":[{"type":"text","text":"cancel-cell"}]})
                for name in ("run_code_cell", "delete_cell"):
                    op = await receive()
                    assert op["params"]["name"] == name
                    await reply(op, {"content":[]})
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


async def parallel_agents():
    """Run generated notebook cells against two fake GPU models in one namespace."""
    from contextlib import nullcontext, redirect_stdout
    from io import StringIO
    from threading import Barrier
    from types import SimpleNamespace

    spec = spec_from_file_location("apex_colab_parallel", BRIDGE)
    bridge = module_from_spec(spec)
    spec.loader.exec_module(bridge)
    class Drive:
        def __init__(self):
            self.changes = []
        async def list_tools(self):
            return [SimpleNamespace(name="get_cells",inputSchema={"properties":{}}),
                    SimpleNamespace(name="update_cell",inputSchema={"properties":{"cellId":{}, "code":{}}})]
        async def call_tool_mcp(self, name, args):
            if name == "get_cells":
                data = {"cells":[{"cellId":"other","code":"print(123)"},
                    {"cellId":"choice","source":json.loads(NOTEBOOK)["cells"][2]["source"]}]}
            else:
                self.changes.append(args)
                data = {}
            return SimpleNamespace(isError=False,structuredContent=data)
    drive = Drive()
    cell = bridge.SelectionCell()
    await cell.sync(drive, {"loadModels":["Example/Chat_2-7B"]})
    assert len(drive.changes) == 1 and drive.changes[0]["cellId"] == "choice"
    assert "Example/Chat_2-7B" in drive.changes[0]["code"]

    models = ["Qwen/Qwen3-1.7B", "Qwen/Qwen3-0.6B"]
    kernel = {"apex_models": {
        name: (SimpleNamespace(device=SimpleNamespace(type="cuda"),
                               config=SimpleNamespace(_name_or_path=name)), None)
        for name in models
    }}
    rendezvous = Barrier(2, timeout=3)
    kernel["rendezvous"] = rendezvous
    from threading import Event
    kernel["stopped"] = Event()
    fake_torch = SimpleNamespace(cuda=SimpleNamespace(
        stream=lambda _: nullcontext(), Stream=object, OutOfMemoryError=MemoryError))
    fake_torch.cuda.is_available = lambda: True
    fake_torch.cuda.empty_cache = fake_torch.cuda.synchronize = lambda: None
    fake_torch.cuda.mem_get_info = lambda: (2**32, 2**33)
    fake_torch.float16 = 0
    pairs = kernel["apex_models"].copy()
    fake_torch.bfloat16 = 1
    load_options = []
    class Loader:
        @staticmethod
        def from_pretrained(repo, **kwargs):
            if kwargs:
                if repo == "Example/TooLarge":
                    raise MemoryError()
                load_options.append(kwargs)
            return SimpleNamespace(to=lambda _: SimpleNamespace(eval=lambda: pairs[repo][0]),
                                   eval=lambda: pairs[repo][0])

    cells = {c["id"]: "".join(c["source"]) for c in json.loads(NOTEBOOK)["cells"]}
    selection = {"loadModels": models[:1], "loadCells": [
        cells[key] for key in ("model-loader", "free-memory", "load-model", "install")
    ]}
    generate = """
import json, base64
call = json.loads(base64.b64decode(payload))
rendezvous.wait()
if call.get('slow'):
    if cancelled.wait(3):
        stopped.set()
answer = (model.config._name_or_path + ':' + call['text']).encode()
return 'APEX_COLAB_ANSWER:' + base64.b64encode(answer).decode()
"""

    async def run_cell(client, code):
        output = StringIO()
        with redirect_stdout(output):
            exec(compile(code, "<simulated-kernel>", "exec"), kernel)
        return output.getvalue()

    class Proxy:
        def is_connected(self):
            return True

        def client_factory(self):
            return self

    events = asyncio.Queue()
    reader = asyncio.StreamReader()

    def send(call):
        reader.feed_data(json.dumps(call).encode() + b"\n")

    with (patch.dict(sys.modules, {"torch": fake_torch, "transformers": SimpleNamespace(StoppingCriteria=object, AutoTokenizer=Loader, AutoModelForCausalLM=Loader, BitsAndBytesConfig=dict)}),
          patch("subprocess.run") as install,
          patch.object(bridge, "GENERATE", generate),
          patch.object(bridge, "run_cell", run_cell),
          patch.object(bridge, "emit", lambda _, **fields: events.put_nowait(fields))):
        state, loaded = await bridge.model_request(None, None)
        assert state == "ready" and json.loads(loaded) == models
        assert await bridge.model_request(None, {"model": "Qwen/Qwen3-8B"}) == ("needsModel", "")
        worker = asyncio.create_task(bridge.handle_requests(Proxy(), reader))
        try:
            for i, repo in enumerate(models):
                send({"id": i, "timeoutSeconds": 5, "request": {"text": str(i), "model": repo}})
            replies = [await asyncio.wait_for(events.get(), 6) for _ in models]
            assert {r["id"]: r["answer"] for r in replies} == {0: models[0]+":0", 1: models[1]+":1"}
            for i in [2, 3]:
                send({"id": i, "timeoutSeconds": 5, "request": {"text": str(i), "model": models[0], "slow": i == 2}})
            reply = await asyncio.wait_for(events.get(), 6)
            assert reply == {"id": 3, "status": "ready", "answer": models[0]+":3"}
            state, loaded = await bridge.model_request(None, selection)
            assert state == "busy" and json.loads(loaded) == models
            send({"cancel": 2})
            reader.feed_eof()
            await asyncio.wait_for(worker, 4)
            assert await asyncio.to_thread(kernel["stopped"].wait, 1)
            await asyncio.sleep(0.02)
            assert not kernel["_apex_jobs"] and events.empty()
            state, loaded = await bridge.model_request(None, selection)
            assert state == "ready" and json.loads(loaded) == models[:1]
            exec(bridge.selection_source(selection), kernel)
            assert kernel["MODEL_IDS"] == models[:1]
            selection["loadModels"] = models
            state, loaded = await bridge.model_request(None, selection)
            assert state == "ready" and json.loads(loaded) == models
            custom = "Example/Chat_2-7B"
            pairs[custom] = (SimpleNamespace(device=SimpleNamespace(type="cuda"),
                                             config=SimpleNamespace(_name_or_path=custom)), None)
            selection["loadModels"] = [custom, "Example/TooLarge"]
            for fmt in ("auto", "fp16", "bf16", "4bit", "8bit"):
                selection["formats"] = {custom: fmt}
                state, loaded = await bridge.model_request(None, selection)
                assert state == "ready" and json.loads(loaded) == [custom]
                options = load_options[-1]
                assert options["use_safetensors"] and not options["trust_remote_code"]
                if fmt.endswith("bit"):
                    assert options["quantization_config"]["load_in_" + fmt]
                else:
                    assert options["dtype"] == {"auto": "auto", "fp16": 0, "bf16": 1}[fmt]
            assert any("bitsandbytes" in c.args[0] for c in install.call_args_list)
        finally:
            worker.cancel()
            await asyncio.gather(worker, return_exceptions=True)
            kernel["_apex_pool"].shutdown()


async def delivery_receipt():
    """Exercise the actual template/generation wrapper with a local tokenizer double."""
    import hashlib
    from types import SimpleNamespace
    from contextlib import nullcontext
    spec = spec_from_file_location("apex_delivery", BRIDGE)
    bridge = module_from_spec(spec)
    spec.loader.exec_module(bridge)
    request = {
        "model": "Qwen/Qwen3-1.7B", "thinking": False, "traceDelivery": True,
        "messages": [{"role": "system", "content": "Mở tài liệu · test"}, {"role": "user", "content": 'private text "web_search"' }],
        "tools": [{"type": "function", "function": {"name": "web_search"}}],
        "inputTokens": 1024, "outputTokens": 8,
    }

    class Inputs(dict):
        def to(self, _device):
            return self

    class Tokenizer:
        def __init__(self, strip):
            self.strip = strip

        def apply_chat_template(self, messages, tools, **kwargs):
            if self.strip:
                return messages[-1]["content"]
            return messages[0]["content"] + json.dumps(tools)

        def __call__(self, *args, **kwargs):
            return Inputs(input_ids=SimpleNamespace(shape=[1, 10]))

        def decode(self, ids, **kwargs):
            assert len(ids) == 2
            return "unchanged answer"

    model = SimpleNamespace(device="cuda", config=SimpleNamespace(_name_or_path=request["model"]),
                            generate=lambda **kwargs: [list(range(12))])
    for strip in [False, True]:
        kernel = {"_ApexStopAfterTool": lambda *args: None}
        exec(next(cell for cell in bridge.runtime_cells() if "def _apex_generate" in cell), kernel)
        async def run_cell(_client, code):
            payload = base64.b64encode(json.dumps(request).encode()).decode()
            assert payload in code
            return kernel["_apex_generate"](model, Tokenizer(strip), None, payload)
        receipt = {}
        with patch.object(bridge, "run_cell", run_cell), patch.dict(sys.modules, {
            "torch": SimpleNamespace(inference_mode=nullcontext),
            "transformers": SimpleNamespace(StoppingCriteriaList=list),
        }):
            assert await bridge.model_request(None, request, receipt) == ("ready", "unchanged answer")
        assert receipt["digest"] == hashlib.sha256(json.dumps(request, sort_keys=True, ensure_ascii=False, separators=(',', ':')).encode()).hexdigest()
        assert receipt["systemInTemplate"] == (not strip)
        assert receipt["toolNamesInTemplate"] == int(not strip)
        assert receipt["inputTokens"] == 10 and receipt["outputTokens"] == 2
        assert "private text" not in str(receipt) and "unchanged answer" not in str(receipt)


async def main():
    await delivery_receipt()
    await parallel_agents()
    await no_deadline_past_120_seconds()
    await smoke(NOTEBOOK, test_model=True)
    await smoke(NOTEBOOK, reject_cell=True)
    await smoke()


asyncio.run(main())
print("Colab smoke passed: notebook pairing, deadline preference and model results checked.")
