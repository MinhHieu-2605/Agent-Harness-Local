import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, symlink, rm, chmod } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { test } from 'node:test';
const require = createRequire(import.meta.url);
const { readDirectorySelection } = require('../desktop/workspace.cjs');

test('desktop đọc thư mục thật, giữ thư mục rỗng/file ẩn và không đi theo symlink vòng', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'agent-harness-folder-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, 'src', 'empty'), { recursive: true });
  await writeFile(path.join(root, '.gitignore'), 'node_modules');
  await writeFile(path.join(root, 'src', 'main.ts'), 'export {};');
  if (process.platform !== 'win32') await symlink(root, path.join(root, 'src', 'back-to-root'));
  const result = await readDirectorySelection(root);
  assert.equal(result.name, path.basename(root));
  assert.ok(result.entries.some(entry => entry.relativePath === 'src/empty' && entry.kind === 'directory'));
  assert.ok(result.entries.some(entry => entry.relativePath === '.gitignore' && entry.kind === 'file'));
  assert.ok(result.entries.some(entry => entry.relativePath === 'src/main.ts' && entry.kind === 'file'));
  assert.ok(!result.entries.some(entry => entry.relativePath.includes('back-to-root/')));
});

test('desktop mở được thư mục gốc rỗng', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'agent-harness-empty-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  assert.deepEqual(await readDirectorySelection(root), { name: path.basename(root), entries: [] });
});


test('một thư mục con không có quyền đọc không làm mất các nhánh còn lại', { skip: process.platform === 'win32' || process.getuid?.() === 0 }, async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'agent-harness-restricted-'));
  const restricted = path.join(root, 'restricted');
  await mkdir(restricted);
  await writeFile(path.join(root, 'visible.txt'), 'visible');
  t.after(async () => { await chmod(restricted, 0o755); await rm(root, { recursive: true, force: true }); });
  await chmod(restricted, 0o000);
  const result = await readDirectorySelection(root);
  assert.ok(result.entries.some(entry => entry.relativePath === 'visible.txt' && entry.kind === 'file'));
  assert.ok(result.entries.some(entry => entry.relativePath === 'restricted' && entry.unreadable === true));
  await assert.rejects(readDirectorySelection(restricted), { code: 'EACCES' });
});
