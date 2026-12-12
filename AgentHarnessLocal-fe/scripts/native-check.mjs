import { spawnSync } from 'node:child_process';
import { nativeEnv } from './native-env.mjs';
const result = spawnSync('cargo', ['test', '--manifest-path', 'src-tauri/Cargo.toml'], { stdio: 'inherit', env: nativeEnv() });
process.exitCode = result.status ?? 1;
