import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createElement, useState } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

let server;
let useChatSessions;
let ChatSessionRow;
let ConfirmDeleteDialog;
before(async () => {
  server = await createServer({ server: { middlewareMode: true, ws: false, hmr: false }, appType: 'custom' });
  ({ useChatSessions } = await server.ssrLoadModule('/src/core/hooks/useChatSessions.hook.ts'));
  ({ ChatSessionRow } = await server.ssrLoadModule('/src/components/shared/ChatSessionRow.tsx'));
});
after(async () => { await server?.close(); });
const noop = () => {};

test('xóa phiên ghim/trong dự án không xóa dự án; xóa phiên đang chọn trả active về null', () => {
  let deletedId;
  let keptActiveId;
  function Scenario() {
    const chat = useChatSessions();
    const [step, setStep] = useState(0);
    if (step === 0) {
      const folderId = chat.createFolder('Dự án cần giữ');
      chat.createSession(folderId);
      chat.createSession();
      chat.createSession();
      setStep(1);
    } else if (step === 1) {
      deletedId = chat.sessions.find(session => session.folderId !== null).id;
      keptActiveId = chat.activeSessionId;
      chat.togglePin(deletedId);
      setStep(2);
    } else if (step === 2) {
      assert.equal(chat.sessions.find(session => session.id === deletedId).pinned, true);
      chat.deleteSession(deletedId);
      setStep(3);
    } else if (step === 3) {
      assert.equal(chat.sessions.length, 2);
      assert.equal(chat.sessions.some(session => session.id === deletedId), false);
      assert.equal(chat.activeSessionId, keptActiveId);
      assert.equal(chat.folders.length, 1);
      chat.deleteSession(keptActiveId);
      setStep(4);
    } else if (step === 4) {
      assert.equal(chat.sessions.length, 1);
      assert.equal(chat.activeSessionId, null);
      chat.deleteSession('missing-session');
      setStep(5);
    } else {
      assert.equal(chat.sessions.length, 1);
      assert.equal(chat.activeSessionId, null);
    }
    return createElement('span', null, step === 5 ? 'verified' : 'pending');
  }
  assert.equal(renderToStaticMarkup(createElement(Scenario)), '<span>verified</span>');
});

test('menu xóa dùng icon thùng rác và cùng class đỏ cho icon/chữ', () => {
  const html = renderToStaticMarkup(createElement(ChatSessionRow, {
    session: { id: 'session-1', title: 'Test', folderId: null, pinned: false }, active: false,
    onSelect: noop, onPin: noop, onRename: noop, onMove: noop, onDelete: noop,
  }));
  assert.match(html, /ui-menu-item is-danger/);
  assert.match(html, /icon--trash/);
  assert.match(html, /Delete chat/);
});

test('cửa sổ xác nhận nêu rõ tên phiên, có Hủy và không xóa khi vừa mở', async () => {
  ({ ConfirmDeleteDialog } = await server.ssrLoadModule('/src/components/ui/ConfirmDeleteDialog.tsx'));
  let deleted = false;
  const html = renderToStaticMarkup(createElement(ConfirmDeleteDialog, { name: 'Phiên cần xác nhận', onConfirm: () => { deleted = true; }, onClose: noop }));
  assert.match(html, /role="alertdialog"/);
  assert.match(html, /Phiên cần xác nhận/);
  assert.match(html, /Cancel/);
  assert.match(html, /ui-button-danger/);
  assert.equal(deleted, false);
});

test('row marks actual running state independently of selection and exposes a checkbox in selection mode', () => {
  const session = { id: 'chat-in-background', title: 'Background chat' };
  const props = {
    session, active: false,
    onSelect: noop, onPin: noop, onRename: noop, onMove: noop, onDelete: noop,
  };
  const running = renderToStaticMarkup(createElement(ChatSessionRow, {
    ...props,
    runningSessionIds: new Set([session.id]),
    selectedSessionIds: new Set([session.id]),
    onToggleSelection: noop,
  }));
  assert.match(running, /icon--chat-running/);
  assert.match(running, /type="checkbox"[^>]*checked/);
  assert.doesNotMatch(running, /chat-row-menu-trigger/);
  const idle = renderToStaticMarkup(createElement(ChatSessionRow, {...props, active: true}));
  assert.doesNotMatch(idle, /icon--chat-running/);
});
