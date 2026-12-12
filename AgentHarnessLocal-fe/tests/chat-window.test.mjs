import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createElement, useState } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { createServer } from 'vite';

let server;
let ChatComposer;
let ChatPermissionMenu;
let useChatSessions;
let MainLayout;
let HomePage;
let LibraryPage;
before(async () => {
  server = await createServer({ server: { middlewareMode: true, ws: false, hmr: false }, appType: 'custom' });
  ({ ChatComposer } = await server.ssrLoadModule('/src/components/shared/ChatComposer.tsx'));
  ({ ChatPermissionMenu } = await server.ssrLoadModule('/src/components/shared/ChatPermissionMenu.tsx'));
  ({ useChatSessions } = await server.ssrLoadModule('/src/core/hooks/useChatSessions.hook.ts'));
  ({ MainLayout } = await server.ssrLoadModule('/src/layouts/MainLayout.tsx'));
  ({ HomePage } = await server.ssrLoadModule('/src/pages/home/HomePage.tsx'));
  ({ LibraryPage } = await server.ssrLoadModule('/src/pages/library/LibraryPage.tsx'));
});
after(async () => { await server?.close(); });
const noop = () => {};

test('chưa có mô hình: ô chọn trống, nút gửi khóa, vẫn nhập bản nháp được', () => {
  const html = renderToStaticMarkup(createElement(ChatComposer, {
    draft: 'Yêu cầu chưa gửi', approvalMode: 'ask', modelId: null, models: [],
    onDraftChange: noop, onApprovalChange: noop, onModelChange: noop, onSend: noop,
  }));
  assert.match(html, /Yêu cầu chưa gửi/);
  assert.match(html, /<select[^>]*aria-label="Model"[^>]*disabled=""/);
  assert.match(html, /aria-label="Send message"[^>]*disabled=""/);
  assert.doesNotMatch(html, /<option\b/);
});

test('menu có đúng ba chế độ và đánh dấu lựa chọn hiện tại', () => {
  const html = renderToStaticMarkup(createElement(ChatPermissionMenu, { value: 'assisted', onChange: noop }));
  for (const label of ['Ask for approval', 'Approve for me', 'Full access']) assert.ok(html.includes(label));
  assert.match(html, /aria-pressed="true"/);
});

test('bản nháp và chế độ riêng từng phiên; không có model thì không gửi hoặc mất draft', () => {
  let firstId;
  let secondId;
  function Scenario() {
    const chat = useChatSessions();
    const [step, setStep] = useState(0);
    if (step === 0) {
      chat.setDraft('Bản nháp thứ nhất');
      setStep(1);
    } else if (step === 1) {
      assert.equal(chat.sessions.length, 1);
      firstId = chat.activeSessionId;
      assert.equal(chat.sessions[0].approvalMode, 'ask');
      chat.setApprovalMode('full');
      setStep(2);
    } else if (step === 2) {
      assert.equal(chat.sessions[0].approvalMode, 'full');
      chat.createSession();
      setStep(3);
    } else if (step === 3) {
      secondId = chat.activeSessionId;
      assert.notEqual(secondId, firstId);
      assert.equal(chat.sessions[0].draft, '');
      assert.equal(chat.sessions[0].approvalMode, 'ask');
      chat.setDraft('Bản nháp thứ hai');
      chat.setApprovalMode('assisted');
      setStep(4);
    } else if (step === 4) {
      chat.selectSession(firstId);
      setStep(5);
    } else {
      const first = chat.sessions.find(session => session.id === firstId);
      const second = chat.sessions.find(session => session.id === secondId);
      assert.equal(first.draft, 'Bản nháp thứ nhất');
      assert.equal(first.approvalMode, 'full');
      assert.equal(second.draft, 'Bản nháp thứ hai');
      assert.equal(second.approvalMode, 'assisted');
      assert.equal(chat.sendMessage(), false);
      assert.equal(first.messages.length, 0);
      assert.equal(first.modelId, null);
    }
    return createElement('span', null, step === 5 ? 'verified' : 'pending');
  }
  assert.equal(renderToStaticMarkup(createElement(Scenario)), '<span>verified</span>');
});

test('khung chat chỉ hiện ở Trang chủ, không lẫn sang Thư viện', () => {
  function renderRoute(path) {
    return renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: [path] },
      createElement(Routes, null, createElement(Route, { element: createElement(MainLayout) },
        createElement(Route, { path: '/', element: createElement(HomePage) }),
        createElement(Route, { path: '/library', element: createElement(LibraryPage) }),
      )),
    ));
  }
  assert.match(renderRoute('/'), /aria-label="Message"/);
  assert.doesNotMatch(renderRoute('/library'), /aria-label="Message"/);
});

test('mỗi chế độ dùng icon riêng, toàn quyền cảnh báo đỏ ở menu và trigger', () => {
  const icons = { ask: 'shield', assisted: 'sparkles', full: 'warning' };
  for (const [mode, icon] of Object.entries(icons)) {
    const html = renderToStaticMarkup(createElement(ChatPermissionMenu, { value: mode, onChange: noop }));
    const trigger = html.slice(0, html.indexOf('</button>'));
    assert.ok(trigger.includes(`icon--${icon}`));
    assert.equal(trigger.includes('is-danger'), mode === 'full');
    assert.match(html, /class="ui-menu-item is-danger[^\"]*"[^>]*>[\s\S]*?icon--warning[\s\S]*?Full access/);
  }
});


test('icon cây thư mục nằm trong header chat, không còn trên File/Folder', () => {
  const html = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(Routes, null, createElement(Route, { element: createElement(MainLayout) }, createElement(Route, { path: '/', element: createElement(HomePage) })))));
  const topbar = html.slice(html.indexOf('class="topbar"'), html.indexOf('</header>'));
  assert.doesNotMatch(topbar, /Open folder window|icon--panel-right/);
  const chatHeader = html.match(/<header class="chat-window-heading">[\s\S]*?<\/header>/)?.[0];
  assert.ok(chatHeader);
  assert.match(chatHeader, /New chat/);
  assert.match(chatHeader, /aria-label="Open folder window"[^>]*aria-expanded="false"[^>]*aria-controls="folder-window"/);
});

test('chat trống có lời gợi ý tiếng Anh theo dự án; có tin nhắn thì ẩn lớp chào',async()=>{
 const {ChatWindow}=await server.ssrLoadModule('/src/components/shared/ChatWindow.tsx');
 const props={session:null,models:[],onDraftChange:noop,onApprovalChange:noop,onModelChange:noop,onSend:noop,onAddAttachments:noop,onRemoveAttachment:noop};
 const empty=renderToStaticMarkup(createElement(ChatWindow,props));assert.match(empty,/chat-empty-state/);assert.match(empty,/What would you like to build\?/);
 const project=renderToStaticMarkup(createElement(ChatWindow,{...props,projectName:'Local Model Lab'}));assert.match(project,/What would you like to build in/);assert.match(project,/Local Model Lab/);
 const messages=renderToStaticMarkup(createElement(ChatWindow,{...props,session:{id:'test',title:'Test',draft:'',messages:[{id:'m1',role:'user',content:'Build a web app'}],attachments:[],approvalMode:'ask',modelId:null}}));assert.doesNotMatch(messages,/chat-empty-state/);assert.match(messages,/Build a web app/);
});

test('lời chào vẫn theo workspace sau khi gõ bản nháp ở chat mới',()=>{
 let projectId;function Scenario(){const chat=useChatSessions();const [step,next]=useState(0);
 if(step===0){projectId=chat.createFolder('Workspace Project');next(1);}else if(step===1){chat.setDraft('Start building');next(2);}else{assert.equal(chat.sessionContext(chat.activeSessionId,projectId).projectName,'Workspace Project');}
 return createElement('span',null,'ok');}
 renderToStaticMarkup(createElement(Scenario));
});

test('lời chào có ba câu tiếng Anh dùng chung, tên dự án chỉ thay vào câu liên quan',async()=>{
 const {ChatEmptyState}=await server.ssrLoadModule('/src/components/shared/ChatEmptyState.tsx');const html=renderToStaticMarkup(createElement(ChatEmptyState,{projectName:'Web Studio'}));
 assert.equal((html.match(/class="chat-welcome-phrase"/g)??[]).length,3);assert.match(html,/What would you like to build in Web Studio\?/);assert.match(html,/turn your ideas into code/);assert.match(html,/Ready to build something together\?/);assert.doesNotMatch(html,/\{project\}/);
});
