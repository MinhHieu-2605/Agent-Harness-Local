import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createServer } from 'vite';

let server;
let buildFileTree;
let directorySelectionFromFiles;
let pickDirectory;
before(async () => {
  server = await createServer({ server: { middlewareMode: true, ws: false, hmr: false }, appType: 'custom' });
  ({ buildFileTree, directorySelectionFromFiles } = await server.ssrLoadModule('/src/core/utils/buildFileTree.util.ts'));
  ({ pickDirectory } = await server.ssrLoadModule('/src/effects/pickDirectory.effect.ts'));
});
after(async () => { await server?.close(); });

test('dựng cây nhiều cấp, sắp thư mục trước file và giữ file ẩn', () => {
  const tree = buildFileTree({ name: 'repo', entries: [
    { relativePath: 'README.md', kind: 'file' },
    { relativePath: 'src/page10.tsx', kind: 'file' },
    { relativePath: '.gitignore', kind: 'file' },
    { relativePath: 'src/page2.tsx', kind: 'file' },
  ] });
  assert.equal(tree.path, 'repo');
  assert.deepEqual(tree.children.map(node => node.name), ['src', '.gitignore', 'README.md']);
  assert.deepEqual(tree.children[0].children.map(node => node.name), ['page2.tsx', 'page10.tsx']);
  assert.equal(tree.children[0].children[0].path, 'repo/src/page2.tsx');
});

test('giữ thư mục rỗng, gộp đường dẫn trùng và xử lý tên __proto__', () => {
  const tree = buildFileTree({ name: 'repo', entries: [
    { relativePath: 'empty', kind: 'directory' },
    { relativePath: '__proto__/a.ts', kind: 'file' },
    { relativePath: '__proto__/a.ts', kind: 'file' },
  ] });
  assert.equal(tree.children.length, 2);
  assert.equal(tree.children.find(node => node.name === 'empty').children.length, 0);
  assert.equal(tree.children.find(node => node.name === '__proto__').children.length, 1);
  assert.deepEqual(buildFileTree({ name: 'empty-root', entries: [] }).children, []);
});

test('chuẩn hóa đường dự phòng webkitRelativePath, không tạo folder giả khi hủy', () => {
  assert.equal(directorySelectionFromFiles([]), null);
  assert.deepEqual(directorySelectionFromFiles([
    { webkitRelativePath: 'Dự án/src/main.ts' },
    { webkitRelativePath: 'Dự án/README.md' },
  ]), { name: 'Dự án', entries: [
    { relativePath: 'src/main.ts', kind: 'file' },
    { relativePath: 'README.md', kind: 'file' },
  ] });
});

test('picker trực tiếp giữ thư mục rỗng, hủy không kích hoạt đường dự phòng', async (t) => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, 'window', descriptor);
    else delete globalThis.window;
  });
  const root = { name: 'repo', kind: 'directory', async *values() {
    yield { name: 'empty', kind: 'directory', async *values() {} };
    yield { name: 'README.md', kind: 'file' };
  } };
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { showDirectoryPicker: async () => root } });
  assert.deepEqual(await pickDirectory(), { name: 'repo', entries: [
    { relativePath: 'empty', kind: 'directory' },
    { relativePath: 'README.md', kind: 'file' },
  ] });
  window.showDirectoryPicker = async () => { throw new DOMException('Cancelled', 'AbortError'); };
  assert.equal(await pickDirectory(), null);
  delete window.showDirectoryPicker;
  assert.equal(await pickDirectory(), undefined);
});


test('ưu tiên cầu nối desktop thay cho API chọn thư mục của trình duyệt', async (t) => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, 'window', descriptor);
    else delete globalThis.window;
  });
  const selection = { name: 'native-root', entries: [] };
  Object.defineProperty(globalThis, 'window', { configurable: true, value: {
    desktop: { pickDirectory: async () => selection },
    showDirectoryPicker: async () => { throw new Error('Không được gọi picker web trong app'); },
  } });
  assert.deepEqual(await pickDirectory(), selection);
});


test('cây giữ trạng thái không đọc được của thư mục con', () => {
  const tree = buildFileTree({ name: 'repo', entries: [{ relativePath: 'restricted', kind: 'directory', unreadable: true }] });
  assert.equal(tree.children[0].unreadable, true);
});

test('refreshing a directory reflects created and deleted files while keeping expanded descendants', async () => {
  const { mergeFolderListing } = await server.ssrLoadModule('/src/core/utils/mergeFolderListing.util.ts');
  const file = relativePath => ({ relativePath, kind: 'file' });
  const dir = (relativePath, loaded) => ({ relativePath, kind: 'directory', loaded });
  const entries = [file('sort_words.py'), file('old.py'), dir('src', true), file('src/keep.py'), dir('removed', true), file('removed/stale.py')];
  const root = mergeFolderListing(entries, '', [file('sort_words.py'), file('sort_words_v3.py'), dir('src', false)]);
  assert.deepEqual(root, [file('src/keep.py'), file('sort_words.py'), file('sort_words_v3.py'), dir('src', true)]);
  const nested = mergeFolderListing(root, 'src', [file('src/new.py')]);
  assert.deepEqual(nested, [file('sort_words.py'), file('sort_words_v3.py'), {...dir('src', true), unreadable: false}, file('src/new.py')]);
});
