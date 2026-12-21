import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

let server;
let FolderWindow;
let ChatAttachmentMenu;
before(async () => {
  server = await createServer({ server: { middlewareMode: true, ws: false, hmr: false }, appType: 'custom' });
  ({ FolderWindow } = await server.ssrLoadModule('/src/components/shared/FolderWindow.tsx'));
  ({ ChatAttachmentMenu } = await server.ssrLoadModule('/src/components/shared/ChatAttachmentMenu.tsx'));
});
after(async () => { await server?.close(); });
const noop = () => {};
const props = { root: null, selectedPath: null, isOpen: true, error: null, onSelectPath: noop, onOpenFolder: noop, onError: noop, onClose: noop };

test('an editable workspace offers creation in the toolbar and actions on tree entries', () => {
  const root = { kind: 'directory', name: 'repo', path: 'repo', children: [
    { kind: 'file', name: 'notes.txt', path: 'repo/notes.txt' },
  ] };
  const html = renderToStaticMarkup(createElement(FolderWindow, { ...props, root, onMutation: async () => {}, onEditFile: noop }));
  assert.match(html, /aria-label="New file"/);
  assert.match(html, /aria-label="New folder"/);
  assert.match(html, /aria-label="File actions"/);
  assert.match(html, /aria-keyshortcuts="F2 Delete"/);
  assert.match(html, /class="file-tree-scroll"[^>]*tabindex="0"/);
  assert.match(html, /data-tree-entry="repo\/notes\.txt"/);
  assert.doesNotMatch(html, /Open another folder/);
});

test('select all targets visible entries while Trash skips descendants of selected folders', async () => {
  const { visibleFolderEntries, topLevelEntries } = await server.ssrLoadModule('/src/core/utils/folderSelection.util.ts');
  const notes = { kind: 'file', path: 'repo/src/notes.txt', name: 'notes.txt' };
  const src = { kind: 'directory', path: 'repo/src', name: 'src', children: [notes] };
  const readme = { kind: 'file', path: 'repo/README', name: 'README' };
  const root = { kind: 'directory', path: 'repo', name: 'repo', children: [src, readme] };
  assert.deepEqual(visibleFolderEntries(root, new Set()), [src, readme]);
  assert.deepEqual(visibleFolderEntries(root, new Set([src.path])), [src, notes, readme]);
  assert.deepEqual(topLevelEntries([notes, readme, src]), [readme, src]);
});

test('cửa sổ render đúng tên thật, dòng đang chọn, cây nhiều cấp và không dùng sprite', () => {
  const root = { kind: 'directory', name: 'My Repo', path: 'My Repo', children: [{ kind: 'directory', name: 'src', path: 'My Repo/src', children: [{ kind: 'file', name: 'main.ts', path: 'My Repo/src/main.ts' }] }] };
  const html = renderToStaticMarkup(createElement(FolderWindow, { ...props, root, selectedPath: 'My Repo/src/main.ts' }));
  assert.match(html, /File tree/);
  assert.match(html, /My Repo\/src\/main.ts/);
  assert.match(html, /file-tree-file is-active/);
  assert.match(html, /aria-current="true"/);
  assert.doesNotMatch(html, /<use\b/);
});

test('thư mục rỗng chỉ hiện tên; đóng chỉ ẩn cửa sổ, vẫn giữ cây', () => {
  const root = { kind: 'directory', name: 'Empty Repo', path: 'Empty Repo', children: [] };
  const open = renderToStaticMarkup(createElement(FolderWindow, { ...props, root }));
  assert.match(open, /<summary[^>]*>.*<span>Empty Repo<\/span><\/summary>/);
  assert.doesNotMatch(open, /Empty folder/);
  const closed = renderToStaticMarkup(createElement(FolderWindow, { ...props, root, isOpen: false }));
  assert.match(closed, /hidden=""/);
  assert.match(closed, /Empty Repo/);
});

test('Tệp và Thư mục trên thanh chính dùng bộ chọn đính kèm, không điều khiển cây', () => {
  const html = renderToStaticMarkup(createElement(ChatAttachmentMenu, { onAdd: noop, variant: 'topbar' }));
  assert.match(html, /class="file-action"[^>]*>File<\/button>/);
  assert.match(html, /class="file-action"[^>]*>Folder<\/button>/);
  assert.match(html, /type="file"[^>]*multiple/);
  assert.match(html, /webkitdirectory/);
  assert.doesNotMatch(html, /aria-controls="folder-window"|popover/);
});


test('phân biệt nhánh không có quyền đọc với thư mục rỗng', () => {
  const root = { kind: 'directory', name: 'repo', path: 'repo', children: [{ kind: 'directory', name: 'restricted', path: 'repo/restricted', children: [], unreadable: true }] };
  const html = renderToStaticMarkup(createElement(FolderWindow, { ...props, root }));
  assert.match(html, /Unreadable/);
});

test('folder panel shows its empty icon only when there is no open folder or pending status', () => {
  const render = overrides => renderToStaticMarkup(createElement(FolderWindow, { ...props, ...overrides }));
  assert.match(render(), /class="folder-empty-state"><svg[^>]*class="icon icon--folder-open [^"]*"[^>]*>.*No folder open/);
  assert.doesNotMatch(render({ loading: true }), /folder-empty-state/);
  assert.doesNotMatch(render({ error: 'Project drive unavailable' }), /folder-empty-state/);
  assert.doesNotMatch(render({ root: { kind: 'directory', name: 'repo', path: 'repo', children: [] } }), /folder-empty-state/);
});
