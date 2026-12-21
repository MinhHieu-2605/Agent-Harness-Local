// Isolated WebKit fault injection. Never intercept the desktop app's normal traffic.
// Default uses Ollama. --after-search scripts the initial lookups only.
// --limit uses no model. All modes execute an actual public Wikipedia search.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer, request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { setTimeout as wait } from 'node:timers/promises';

const limit = process.argv.includes('--limit');
const scripted = limit || process.argv.includes('--after-search');
const endpoint = new URL(process.env.AGENT_HARNESS_PROMPT_SMOKE_URL || 'http://127.0.0.1:11434');
if (endpoint.username || endpoint.password || endpoint.search || endpoint.hash ||
    !['http:', 'https:'].includes(endpoint.protocol)) throw Error('Use a plain Ollama URL without credentials.');
endpoint.pathname = endpoint.pathname.replace(/\/$/, '') + '/api/chat';
const send = endpoint.protocol === 'https:' ? httpsRequest : httpRequest;
const setup = [
  { name:'read_prompt_document', arguments:{item:'analysis'} },
  { name:'read_tool_catalog', arguments:{branch:'web'} },
  { name:'read_tool_guide', arguments:{branch:'web', tool:'web_search'} },
  { name:'web_search', arguments:{query:'Rust programming language', source:'wikipedia'} },
];
const failures = limit ? 4 : 2;
let index = 0, injected = 0, source, resumed = false, failed = false;
const server = createServer(async (req, res) => {
  if (req.method !== 'POST' || req.url !== '/api/chat') return res.writeHead(404).end();
  try {
    const parts = [];
    for await (const chunk of req) parts.push(chunk);
    const body = Buffer.concat(parts);
    const request = JSON.parse(body);
    if (request.model !== 'qwen3:8b') throw Error('Unexpected model');
    const last = request.messages.at(-1);
    const tools = request.tools?.map(t => t.function.name) ?? [];
    const respond = (message) => res.writeHead(200, {'Content-Type':'application/x-ndjson'})
      .end(JSON.stringify({message:{role:'assistant', content:'', ...message}, done:true, done_reason:'stop'})+'\n');
    if (scripted && index < setup.length) {
      const fn = setup[index++];
      if (!tools.includes(fn.name)) throw Error('Setup tool unavailable');
      console.log('Scripted setup', fn.name);
      return respond({tool_calls:[{function:fn}]});
    }
    if (!source && last.tool_name === 'web_search') {
      const result = JSON.parse(last.content);
      if (result.status !== 'succeeded' || !result.results?.[0]?.url) throw Error('Search produced no URL');
      source = result.results[0].url;
    }
    if (source && !resumed && injected > 0) {
      if (tools.length !== 1 || !['read_tool_guide','web_fetch'].includes(tools[0]) ||
          !last.content.includes('Retry ' + injected + '/3') || !last.content.includes('web_fetch') ||
          (tools[0] === 'web_fetch' && !last.content.includes(source))) throw Error('Wrong correction');
    }
    if (source && injected < failures) {
      console.log('Injecting empty response', ++injected);
      await wait(700);
      return respond({});
    }
    if (limit) throw Error('Unexpected extra request');
    if (source) resumed = true;
    const upstream = send(endpoint, {method:'POST', headers:{'Content-Type':'application/json'}}, response => {
      res.writeHead(response.statusCode, {'Content-Type':'application/x-ndjson'});
      response.pipe(res);
    });
    upstream.on('error', () => res.destroy());
    res.on('close', () => upstream.destroy());
    upstream.end(body);
  } catch (error) {
    failed = true;
    console.error('Retry smoke failed', error instanceof SyntaxError ? 'Invalid JSON' : error.message);
    res.writeHead(400).end();
  }
});
server.listen(0,'127.0.0.1');
await once(server, 'listening');
try {
  const child = spawn(process.execPath, ['scripts/check-web-resume.mjs'], {
    stdio:'inherit',
    env:{...process.env, AGENT_HARNESS_SMOKE_RETRY:limit?'limit':'1',
      AGENT_HARNESS_PROMPT_SMOKE_URL:'http://127.0.0.1:'+server.address().port},
  });
  const [code] = await once(child,'exit');
  if (failed || code !== 0 || !source || injected !== failures || (!limit && !resumed)) process.exitCode = 1;
} finally {
  server.close();
  server.closeAllConnections();
}
