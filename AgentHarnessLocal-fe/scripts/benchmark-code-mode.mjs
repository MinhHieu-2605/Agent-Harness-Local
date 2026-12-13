import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer, request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { nativeEnv } from './native-env.mjs';

const [providerUrl, model, project, requestedMode = 'both'] = process.argv.slice(2);
if (!providerUrl || !model || !project || !['normal', 'code', 'both'].includes(requestedMode)) {
  console.error('Usage: node scripts/benchmark-code-mode.mjs OLLAMA_URL MODEL PROJECT_PATH [normal|code|both]');
  process.exit(2);
}
const provider = new URL(providerUrl);
if (!['http:', 'https:'].includes(provider.protocol) || provider.username || provider.password || provider.search || provider.hash) {
  throw new Error('Provide an HTTP(S) Ollama base URL without credentials, query or fragment.');
}
const providerPath = provider.pathname.replace(/\/$/, '');
provider.pathname = `${providerPath.endsWith('/api') ? providerPath : `${providerPath}/api`}/chat`;
const forward = provider.protocol === 'https:' ? httpsRequest : httpRequest;
const appDirectory = fileURLToPath(new URL('../', import.meta.url));

// Forward unmodified streaming payloads. Keep and print only status, usage and validation metadata.
function meter(records) {
  return createServer((incoming, outgoing) => {
    if (incoming.method !== 'POST' || incoming.url !== '/api/chat') {
      outgoing.writeHead(404).end();
      return;
    }
    const record = { status: null, prompt_tokens: null, generated_tokens: null };
    records.push(record);
    const trip = forward(provider, {
      method: 'POST',
      headers: {
        'Content-Type': incoming.headers['content-type'],
        'Content-Length': incoming.headers['content-length'],
        'Accept-Encoding': 'identity',
      },
    }, (response) => {
      record.status = response.statusCode;
      outgoing.writeHead(record.status, {
        'Content-Type': response.headers['content-type'] || 'application/json',
        Connection: 'close',
      });
      let currentLine = '';
      function observe(line) {
        try {
          const frame = JSON.parse(line);
          if (frame.done === true) {
            record.prompt_tokens = frame.prompt_eval_count ?? null;
            record.generated_tokens = frame.eval_count ?? null;
          }
        } catch {
          // The agent validates the original bytes. Ignore non-JSON lines in the meter.
        }
      }
      response.on('data', (chunk) => {
        currentLine += chunk.toString('utf8');
        const lines = currentLine.split('\n');
        currentLine = lines.pop();
        lines.forEach(observe);
        if (!outgoing.write(chunk)) response.pause();
      });
      outgoing.on('drain', () => response.resume());
      response.on('end', () => {
        observe(currentLine);
        outgoing.end();
      });
      response.on('error', () => outgoing.destroy());
    });
    trip.on('error', () => {
      if (!outgoing.headersSent) outgoing.writeHead(502);
      outgoing.end();
    });
    trip.setTimeout(180_000, () => trip.destroy());
    outgoing.on('close', () => trip.destroy());
    incoming.pipe(trip);
  });
}

async function benchmark(mode) {
  const records = [];
  const server = meter(records);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const child = spawn('cargo', [
      'test', '--manifest-path', 'src-tauri/Cargo.toml', '--lib',
      'services::agent::code_mode_benchmark::live_code_mode_benchmark',
      '--', '--exact', '--ignored', '--nocapture',
    ], {
      cwd: appDirectory,
      env: {
        ...nativeEnv(),
        APEX_BENCHMARK_PROJECT: resolve(project),
        APEX_BENCHMARK_MODEL: model,
        APEX_BENCHMARK_PROXY: `http://127.0.0.1:${server.address().port}`,
        APEX_BENCHMARK_MODE: mode,
      },
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    let output = '';
    child.stdout.setEncoding('utf8').on('data', (chunk) => { output += chunk; });
    const [exitCode] = await once(child, 'close');
    const marker = 'APEX_BENCHMARK ';
    const measurement = output.split('\n').find((line) => line.startsWith(marker));
    const usageComplete = records.length > 0 && records.every((record) => (
      record.status === 200 && Number.isSafeInteger(record.prompt_tokens) && Number.isSafeInteger(record.generated_tokens)
    ));
    const promptTokens = usageComplete ? records.reduce((sum, record) => sum + record.prompt_tokens, 0) : null;
    const generatedTokens = usageComplete ? records.reduce((sum, record) => sum + record.generated_tokens, 0) : null;
    console.log(JSON.stringify({
      mode,
      model,
      ...(measurement && JSON.parse(measurement.slice(marker.length))),
      model_calls: records.length,
      prompt_tokens: promptTokens,
      generated_tokens: generatedTokens,
      total_tokens: usageComplete ? promptTokens + generatedTokens : null,
      responses: records,
      passed: exitCode === 0 && Boolean(measurement) && usageComplete,
    }));
    return exitCode === 0 && Boolean(measurement) && usageComplete;
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}

for (const mode of requestedMode === 'both' ? ['normal', 'code'] : [requestedMode]) {
  if (!await benchmark(mode)) process.exitCode = 1;
}
