import { homedir } from 'node:os';
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
export function nativeEnv() {
  const cache = path.join(homedir(), '.cache/agent-harness-local');
  const root = path.join(cache, 'sysroot');
  const lib = path.join(root, 'usr/lib/x86_64-linux-gnu');
  const env = { ...process.env, CARGO_TARGET_DIR: process.env.CARGO_TARGET_DIR || path.join(cache, 'rust-target'), CARGO_BUILD_JOBS: process.env.CARGO_BUILD_JOBS || '2', APPIMAGE_EXTRACT_AND_RUN: '1' };
  mkdirSync(env.CARGO_TARGET_DIR, { recursive: true });
  if (existsSync(path.join(lib, 'pkgconfig/webkit2gtk-4.1.pc'))) {
    for (const [key, entries] of Object.entries({ PKG_CONFIG_PATH: [path.join(lib, 'pkgconfig'), path.join(root, 'usr/share/pkgconfig')], LIBRARY_PATH: [lib], LD_LIBRARY_PATH: [path.join(root, 'runtime-lib')], PATH: [path.join(root, 'usr/bin')] })) env[key] = [...entries, env[key]].filter(Boolean).join(path.delimiter);
  }
  return env;
}
