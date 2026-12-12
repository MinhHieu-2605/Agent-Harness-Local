import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createElement, useState } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

let server;
let useChatSessions;
let ChatAttachmentMenu;
let ChatPermissionMenu;
before(async () => {
  server = await createServer({ server: { middlewareMode: true, ws: false, hmr: false }, appType: 'custom' });
  ({ useChatSessions } = await server.ssrLoadModule('/src/core/hooks/useChatSessions.hook.ts'));
  ({ ChatPermissionMenu } = await server.ssrLoadModule('/src/components/shared/ChatPermissionMenu.tsx'));
});
after(async () => { await server?.close(); });
const noop = () => {};

function folderFile(name, relativePath) {
  const file = new File(['source'], name, { type: 'text/plain' });
  Object.defineProperty(file, 'webkitRelativePath', { value: relativePath });
  return file;
}

test('đính kèm tệp/thư mục giữ File thật, gỡ từng mục và độc lập theo phiên', () => {
  const file = new File(['notes'], 'notes.txt', { type: 'text/plain' });
  const source = folderFile('main.ts', 'Dự án/src/main.ts');
  const readme = folderFile('README.md', 'Dự án/README.md');
  let firstId;
  function Scenario() {
    const chat = useChatSessions();
    const [step, setStep] = useState(0);
    if (step === 0) {
      chat.addAttachments([], 'file');
      chat.addAttachments([file], 'file');
      setStep(1);
    } else if (step === 1) {
      assert.equal(chat.sessions.length, 1);
      firstId = chat.activeSessionId;
      assert.equal(chat.sessions[0].attachments[0].files[0], file);
      chat.addAttachments([source, readme], 'folder');
      setStep(2);
    } else if (step === 2) {
      const items = chat.sessions[0].attachments;
      assert.equal(items.length, 2);
      assert.equal(items[1].kind, 'folder');
      assert.equal(items[1].name, 'Dự án');
      assert.equal(items[1].files[0].webkitRelativePath, 'Dự án/src/main.ts');
      chat.removeAttachment(items[0].id);
      setStep(3);
    } else if (step === 3) {
      assert.equal(chat.sessions[0].attachments.length, 1);
      assert.equal(chat.sendMessage(), false);
      chat.createSession();
      setStep(4);
    } else if (step === 4) {
      assert.equal(chat.sessions[0].attachments.length, 0);
      chat.selectSession(firstId);
      setStep(5);
    } else {
      const current = chat.sessions.find(session => session.id === firstId);
      assert.equal(current.attachments.length, 1);
      assert.equal(current.attachments[0].files.length, 2);
      assert.equal(chat.sendMessage(), false);
    }
    return createElement('span', null, step === 5 ? 'verified' : 'pending');
  }
  assert.equal(renderToStaticMarkup(createElement(Scenario)), '<span>verified</span>');
});

test('nút cộng có Upload files và Upload folder; quyền không còn mũi tên', async () => {
  ({ ChatAttachmentMenu } = await server.ssrLoadModule('/src/components/shared/ChatAttachmentMenu.tsx'));
  const html = renderToStaticMarkup(createElement(ChatAttachmentMenu, { onAdd: noop }));
  assert.match(html, /icon--plus/);
  assert.match(html, /Upload files/);
  assert.match(html, /Upload folder/);
  assert.match(html, /webkitdirectory/);
  const permissions = renderToStaticMarkup(createElement(ChatPermissionMenu, { value: 'full', onChange: noop }));
  assert.doesNotMatch(permissions, /ui-menu-trigger-chevron/);
  assert.match(permissions, /Full access/);
});
