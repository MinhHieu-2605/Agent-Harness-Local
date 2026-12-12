import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

let server;
let FolderWindow;
let FileActions;
before(async () => {
  server = await createServer({ server: { middlewareMode: true, ws: false, hmr: false }, appType: 'custom' });
  ({ FolderWindow } = await server.ssrLoadModule('/src/components/shared/FolderWindow.tsx'));
  ({ FileActions } = await server.ssrLoadModule('/src/components/shared/FileActions.tsx'));
});
after(async () => { await server?.close(); });
const noop = () => {};
const props = { root: null, selectedPath: null, isOpen: true, error: null, onSelectPath: noop, onOpenFolder: noop, onError: noop, onClose: noop };

test('cửa sổ render đúng tên thật, dòng đang chọn, cây nhiều cấp và không dùng sprite', () => {
  const root = { kind: 'directory', name: 'My Repo', path: 'My Repo', children: [{ kind: 'directory', name: 'src', path: 'My Repo/src', children: [{ kind: 'file', name: 'main.ts', path: 'My Repo/src/main.ts' }] }] };
  const html = renderToStaticMarkup(createElement(FolderWindow, { ...props, root, selectedPath: 'My Repo/src/main.ts' }));
  assert.match(html, /File tree/);
  assert.match(html, /My Repo\/src\/main.ts/);
  assert.match(html, /file-tree-file is-active/);
  assert.match(html, /aria-current="true"/);
  assert.doesNotMatch(html, /<use\b/);
});

test('thư mục rỗng có thông báo; đóng chỉ ẩn cửa sổ, vẫn giữ cây', () => {
  const root = { kind: 'directory', name: 'Empty Repo', path: 'Empty Repo', children: [] };
  const html = renderToStaticMarkup(createElement(FolderWindow, { ...props, root, isOpen: false }));
  assert.match(html, /Empty folder/);
  assert.match(html, /hidden=""/);
  assert.match(html, /Empty Repo/);
});

test('Folder mở lại cây có sẵn mà không ép chọn lại thư mục', () => {
  const html = renderToStaticMarkup(createElement(FileActions, { onOpenFolder: noop, onFolderError: noop, hasFolder: true, isFolderOpen: false, onShowFolder: noop }));
  assert.match(html, /aria-controls="folder-window"/);
  assert.match(html, /aria-expanded="false"/);
  assert.doesNotMatch(html, /webkitdirectory/);
});


test('phân biệt nhánh không có quyền đọc với thư mục rỗng', () => {
  const root = { kind: 'directory', name: 'repo', path: 'repo', children: [{ kind: 'directory', name: 'restricted', path: 'repo/restricted', children: [], unreadable: true }] };
  const html = renderToStaticMarkup(createElement(FolderWindow, { ...props, root }));
  assert.match(html, /Unreadable/);
});
