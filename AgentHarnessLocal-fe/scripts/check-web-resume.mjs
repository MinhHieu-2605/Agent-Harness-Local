// Opt-in live test. Use an Ollama base URL with qwen3:8b installed, without credentials.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { nativeEnv } from './native-env.mjs';

const env = nativeEnv();
const url = new URL(env.AGENT_HARNESS_PROMPT_SMOKE_URL || 'http://127.0.0.1:11434');
if (url.username || url.password || url.search || url.hash || !['http:', 'https:'].includes(url.protocol)) {
  throw Error('Use a plain Ollama base URL without credentials.');
}
const build = spawnSync('cargo', ['build', '--manifest-path', 'src-tauri/Cargo.toml', '--features', 'native-smoke'],
  { env, stdio: 'inherit' });
if (build.status !== 0) process.exit(1);
const root = mkdtempSync(path.join(tmpdir(), 'apex-web-resume-'));
try {
  const app = path.join(env.CARGO_TARGET_DIR, 'debug/agent-harness-local');
  const smoke = spawnSync('xvfb-run', ['-a', app], {
    env: {
      ...env, AGENT_HARNESS_PROMPT_SMOKE_URL: url.href.replace(/\/$/, ''),
      AGENT_HARNESS_SMOKE_DATA: path.join(root, 'app'), AGENT_HARNESS_SMOKE_WEB: '1',
      XDG_DATA_HOME: path.join(root, 'data'),
    },
    encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], timeout: env.AGENT_HARNESS_SMOKE_THINK === '1' ? 3900000 : 2100000,
  });
  if (smoke.error) throw smoke.error;
  process.stdout.write(smoke.stdout);
  const result = smoke.stdout.split('\n').find(line => line.startsWith('NATIVE_SMOKE_RESULT='));
  if (smoke.status !== 0 || !result || !JSON.parse(result.slice('NATIVE_SMOKE_RESULT='.length)).ok) {
    process.exitCode = 1;
  }
} finally {
  rmSync(root, {recursive:true, force:true});
}
