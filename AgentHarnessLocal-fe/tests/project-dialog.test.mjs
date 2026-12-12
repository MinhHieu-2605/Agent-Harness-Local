import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createElement, useState } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

let server;
let ProjectDialog;
let FolderWindow;
let ChatProjectRow;
let useProjectWorkspace;
before(async () => {
  server = await createServer({ server: { middlewareMode: true, ws: false, hmr: false }, appType: 'custom' });
  ({ ProjectDialog } = await server.ssrLoadModule('/src/components/shared/ProjectDialog.tsx'));
  ({ FolderWindow } = await server.ssrLoadModule('/src/components/shared/FolderWindow.tsx'));
  ({ ChatProjectRow } = await server.ssrLoadModule('/src/components/shared/ChatProjectRow.tsx'));
  ({ useProjectWorkspace } = await server.ssrLoadModule('/src/core/hooks/useProjectWorkspace.hook.ts'));
});
after(async () => { await server?.close(); });
const noop = () => {};

test('form tạo dự án có tên và nút chọn thư mục khi mở từ danh sách dự án', () => {
  const html = renderToStaticMarkup(createElement(ProjectDialog, { initialDirectory: null, onConfirm: noop, onClose: noop }));
  assert.match(html, /Project name/);
  assert.match(html, /Project folder/);
  assert.match(html, /Choose folder/);
  assert.match(html, /No folder selected/);
});

test('mở từ Folder giữ thư mục đã chọn nhưng vẫn cần nhập tên dự án', () => {
  const html = renderToStaticMarkup(createElement(ProjectDialog, { initialDirectory: { name: 'actual-repo', entries: [] }, onConfirm: noop, onClose: noop }));
  assert.match(html, /actual-repo/);
  assert.match(html, /name="projectTitle"/);
  assert.match(html, /value=""/);
});

test('tiêu đề cửa sổ dùng tên dự án, cây vẫn giữ đúng tên folder thật', () => {
  const root = { name: 'actual-repo', path: 'actual-repo', kind: 'directory', children: [] };
  const html = renderToStaticMarkup(createElement(FolderWindow, { root, projectTitle: 'Website bán hàng', selectedPath: null, isOpen: true, error: null, onSelectPath: noop, onOpenFolder: noop, onError: noop, onClose: noop }));
  assert.match(html, /Website bán hàng/);
  assert.match(html, /actual-repo/);
});

test('dòng dự án có hành động mở lại thư mục đã gắn', () => {
  const html = renderToStaticMarkup(createElement(ChatProjectRow, { folder: { id: 'project-1', title: 'Website' }, sessions: [], activeSessionId: null, rowProps: { onSelect: noop, onPin: noop, onRename: noop, onMove: noop, onDelete: noop }, onCreateSession: noop, onRename: noop, onOpenFolder: noop }));
  assert.match(html, /Open project folder/);
});


test('tạo nhiều dự án giữ đúng cây riêng; mở lại và đổi tên không mất liên kết', () => {
  function Scenario() {
    const projects = useProjectWorkspace();
    const [step, setStep] = useState(0);
    if (step === 0) {
      assert.equal(projects.createProject('   ', { name: 'unused', entries: [] }), false);
      assert.equal(projects.chat.folders.length, 0);
      assert.equal(projects.createProject('Website A', { name: 'folder-a', entries: [] }), true);
      setStep(1);
    } else if (step === 1) {
      assert.equal(projects.chat.folders[0].title, 'Website A');
      assert.equal(projects.workspace.root.name, 'folder-a');
      projects.createProject('Website B', { name: 'folder-b', entries: [] });
      setStep(2);
    } else if (step === 2) {
      assert.equal(projects.chat.folders.length, 2);
      assert.equal(projects.workspace.root.name, 'folder-b');
      assert.equal(projects.workspace.openProject(projects.chat.folders[0].id), true);
      setStep(3);
    } else if (step === 3) {
      assert.equal(projects.workspace.root.name, 'folder-a');
      projects.chat.renameFolder(projects.chat.folders[0].id, 'Website A mới');
      setStep(4);
    } else {
      assert.equal(projects.chat.folders[0].title, 'Website A mới');
      assert.equal(projects.workspace.root.name, 'folder-a');
      assert.equal(projects.workspace.activeProjectId, projects.chat.folders[0].id);
      assert.equal(projects.workspace.openProject('missing-project'), false);
    }
    return createElement('span', null, step === 4 ? 'verified' : 'pending');
  }
  assert.equal(renderToStaticMarkup(createElement(Scenario)), '<span>verified</span>');
});

test('new independent chat clears the previous tree; project chats restore only their own tree',()=>{
 let projectA,projectB,chatA,chatB,loose;
 function Scenario(){const p=useProjectWorkspace();const [step,next]=useState(0);
 if(step===0){p.createProject('A',{name:'tree-a',entries:[]});next(1);}
 else if(step===1){projectA=p.chat.folders[0].id;assert.equal(p.chat.sessions.find(s=>s.id===p.chat.activeSessionId)?.folderId,projectA);chatA=p.chat.createSession(projectA);next(2);}
 else if(step===2){assert.equal(p.workspace.root.name,'tree-a');p.createProject('B',{name:'tree-b',entries:[]});next(3);}
 else if(step===3){projectB=p.chat.folders[1].id;chatB=p.chat.createSession(projectB);next(4);}
 else if(step===4){assert.equal(p.workspace.root.name,'tree-b');loose=p.chat.createSession();next(5);}
 else if(step===5){assert.equal(p.workspace.root,null);assert.equal(p.workspace.activeProjectId,null);p.chat.selectSession(chatA);next(6);}
 else if(step===6){assert.equal(p.workspace.root.name,'tree-a');p.chat.selectSession(chatB);next(7);}
 else if(step===7){assert.equal(p.workspace.root.name,'tree-b');p.chat.selectSession(loose);next(8);}
 else {assert.equal(p.workspace.root,null);assert.equal(p.chat.sessionContext(loose,projectA).projectName,undefined);}
 return createElement('span',null,step===8?'verified':'pending');}
 assert.equal(renderToStaticMarkup(createElement(Scenario)),'<span>verified</span>');
});
