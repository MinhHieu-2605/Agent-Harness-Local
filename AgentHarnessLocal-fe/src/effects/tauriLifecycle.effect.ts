// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Vòng đời native và vùng kéo, không giữ dữ liệu nghiệp vụ ===
import { getCurrentWindow } from '@tauri-apps/api/window';
import { emit, listen } from '@tauri-apps/api/event';
import { invoke } from '@tauri-apps/api/core';
import { queueCodeAction } from '../core/hooks/useStandaloneCode.hook';
import { isCodeWindowOpen } from '../api/codeWindow.api';
import type { TerminalState } from '../config/terminal.config';
import type { BrowserSnapshot } from '../config/browser.config';

// === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Flush do core cung cấp qua callback ===
export async function installTauriLifecycle(flush: () => Promise<void>) {
  const current = getCurrentWindow();
  let closing = false;
  const stopFlush = await listen<{ id: string }>('app-flush-request', async ({ payload }) => {
    if (current.label !== 'chat') return;
    const root = document.getElementById('root');
    if (root) root.inert = true;
    try { await flush(); await emit('app-flush-result', { id: payload.id, ok: true }); }
    catch (error) { if (root) root.inert = false; await emit('app-flush-result', { id: payload.id, ok: false, error: String(error) }); }
    // A successful acknowledgment keeps the editor frozen until destruction.
    // The parent sends cancellation if replacement/close fails.
  });
  const stopCancel = await listen('app-flush-cancel', () => { if (!closing) { const root = document.getElementById('root'); if (root) root.inert = false; } });
  const stopClose = await current.onCloseRequested(async (event) => {
    if (closing) return;
    event.preventDefault();
    if (current.label === 'code-window') {
      try { await queueCodeAction({ kind: 'dock' }); }
      catch (error) { window.alert(String(error)); }
      return;
    }
    if (current.label === 'main' && await isCodeWindowOpen().catch(() => false)) {
      await current.hide();
      return;
    }
    if(current.label==='terminal-window'){
      try {const terminal=await invoke<TerminalState>('terminal_state');if(terminal.canDock)await invoke('terminal_action',{action:'dock'});else {closing=true;await current.destroy();}}
      catch(error){window.alert(`Could not return the terminal to the app: ${String(error)}`);}
      return;
    }
    if(current.label==='browser-window'){
      try {const browser=await invoke<BrowserSnapshot|null>('browser_control',{request:{action:'state'}});if(browser?.canDock)await invoke('browser_control',{request:{action:'dock'}});else {closing=true;await current.destroy();}}
      catch(error){window.alert(`Could not return the browser to the app: ${String(error)}`);}
      return;
    }
    const guard = new Event('app:before-close', { cancelable: true });
    window.dispatchEvent(guard);
    if (guard.defaultPrevented && !window.confirm('Discard unsaved code changes?')) return;
    const root = document.getElementById('root');
    if (root) root.inert = true;
    try { await flush(); await flushOtherChatWindow();
      if(current.label==='main'){
        const browser=await invoke<BrowserSnapshot|null>('browser_control',{request:{action:'state'}});
        const terminal=await invoke<TerminalState>('terminal_state');
        if(browser?.detached||terminal.detached){await current.hide();if(root)root.inert=false;return;}
      }
      closing = true; await current.close(); }
    catch (error) { if (root) root.inert = false; window.alert(`Could not save your data. The app has stayed open.\n${String(error)}`); }
  });
  function drag(event: PointerEvent) {
    const target = event.target as Element;
    if ((current.label === 'terminal-window' || current.label === 'code-window') && event.button === 0 && target.closest('.terminal-native-resize-handle, .code-native-resize-handle')){void current.startResizeDragging('SouthEast');return;}
    if(current.label==='browser-window'&&event.button===0&&target.closest('.browser-resize-handle')){void current.startResizeDragging('SouthEast');return;}
    if (event.button === 0 && target.closest('.topbar, .terminal-window-heading, .terminal-panel.is-standalone .terminal-heading, .chat-window-heading, .browser-window.is-standalone .browser-toolbar') && !target.closest('button, a, input, textarea, select, [role="separator"]')) void current.startDragging();
  }
  document.addEventListener('pointerdown', drag);
  return () => { stopClose(); stopFlush(); stopCancel(); document.removeEventListener('pointerdown', drag); };
}

export async function flushOtherChatWindow() {
  const current = getCurrentWindow();
    if (current.label !== 'main' || !await invoke<boolean>('chat_exists')) return;
    const id = crypto.randomUUID();
    let stop: (() => void) | undefined;
    try {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => { stop?.(); reject(new Error('The chat window could not finish saving. Please try again.')); }, 10000);
        void listen<{ id: string; ok: boolean; error?: string }>('app-flush-result', ({ payload }) => {
          if (payload.id !== id) return;
          clearTimeout(timer); stop?.(); payload.ok ? resolve() : reject(new Error(payload.error));
        }).then((unlisten) => { stop = unlisten; return emit('app-flush-request', { id }); }).catch((error) => { clearTimeout(timer); reject(error); });
      });
      let stopDestroyed: (() => void) | undefined;
      let timeout: ReturnType<typeof setTimeout> | undefined;
      try {
        const destroyed = new Promise<void>((resolve, reject) => {
          timeout = setTimeout(() => reject(new Error('The previous chat window has not closed. Please try again.')), 10000);
          void listen('chat-destroyed', () => resolve()).then(async (unlisten) => {
            stopDestroyed = unlisten;
            try { await invoke('window_action', { target: 'chat', action: 'close' }); } catch (error) { reject(error); }
          }).catch(reject);
        });
        await destroyed;
      } finally { if (timeout) clearTimeout(timeout); stopDestroyed?.(); }
    } catch (error) { await emit('app-flush-cancel'); throw error; } finally { stop?.(); }
  }
