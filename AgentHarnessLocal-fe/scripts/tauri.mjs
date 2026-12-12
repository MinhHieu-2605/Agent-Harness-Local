// Keep all Cargo artifacts outside the source repo; use standard system development libraries.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { nativeEnv } from './native-env.mjs';
const command = fileURLToPath(new URL(process.platform === 'win32' ? '../node_modules/.bin/tauri.cmd' : '../node_modules/.bin/tauri', import.meta.url));
const child = spawn(command, process.argv.slice(2), { stdio: 'inherit', env: nativeEnv(), shell: false });
child.on('error', (error) => { console.error(error.message); process.exitCode = 1; });
child.on('exit', (code) => { process.exitCode = code ?? 1; });
