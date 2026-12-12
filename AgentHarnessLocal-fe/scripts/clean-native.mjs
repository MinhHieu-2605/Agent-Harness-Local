// Explicit cleanup touches only Cargo dev artifacts, never app_data_dir or source projects.
import { spawnSync } from 'node:child_process';
import { nativeEnv } from './native-env.mjs';
const args = ['clean', '--manifest-path', 'src-tauri/Cargo.toml', '--profile', 'dev'];
if (process.argv.includes('--dry-run')) args.push('--dry-run');
const result = spawnSync('cargo', args, { stdio: 'inherit', env: nativeEnv() });
process.exitCode = result.status ?? 1;
