// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Điều phối vòng đời native qua API desktop ===
import {
  backgroundCloseAction, browserWindowState, closeDetachedChat, detachedChatExists, closeBrowserWindow,
  dockTerminalWindow, emit, exitApex, getCurrentWindow, hideApexInBackground, listen, terminalWindowState,
} from '../../api/tauriLifecycle.api';
import { isCodeWindowOpen } from '../../api/codeWindow.api';
import { queueCodeAction } from '../hooks/useStandaloneCode.hook';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Bootstrap cung cấp listener kéo và hàm dọn dẹp ===
type InstallDrag = (windowLabel: string, move: () => void, resize: () => void) => () => void;

// === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Flush do core cung cấp qua callback ===
// Điều phối đóng cửa sổ theo loại và giữ nguyên xác nhận lưu dữ liệu.
export async function installTauriLifecycle(flush: () => Promise<void>, installDrag: InstallDrag) {
  const current = getCurrentWindow();
  let closing = false;
  let closeInProgress = false;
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
  const stopClose = await current.onCloseRequested((event) => {
    if (closing) return;
    event.preventDefault();
    void requestClose(false);
  });
  const stopQuit = current.label === 'main'
    ? await listen('app:quit-requested', () => { void requestClose(true); })
    : undefined;
  const stopDrag = installDrag(current.label,
    () => { void current.startDragging(); },
    () => { void current.startResizeDragging('SouthEast'); },
  );
  return () => { stopClose(); stopFlush(); stopCancel(); stopQuit?.(); stopDrag(); };

  // Chỉ xử lý một yêu cầu đóng, kể cả khi người dùng bấm nhiều lần.
  async function requestClose(quit: boolean) {
    if (closing || closeInProgress) return;
    closeInProgress = true;
    try {
      await closeOrHide(quit);
    } catch (error) {
      closing = false;
      const root = document.getElementById('root');
      if (root) root.inert = false;
      window.alert(`Could not save your data. The app has stayed open.\n${String(error)}`);
    } finally {
      closeInProgress = false;
    }
  }

  // Ẩn cửa sổ giữ nguyên kết nối và state của renderer; thoát hẳn chạy luồng lưu hiện có.
  async function closeOrHide(quit: boolean) {
    if (current.label === 'main' && !quit) {
      await flush();
      const action = await backgroundCloseAction();
      if (action === 'hide') {
        await hideApexInBackground();
        return;
      }
      quit = action === 'quit';
    }
    if (current.label === 'memory-window') {
      closing = true;
      await current.destroy();
      return;
    }
    if (current.label === 'code-window') {
      try { await queueCodeAction({ kind: 'dock' }); }
      catch (error) { window.alert(String(error)); }
      return;
    }
    if (current.label === 'main' && await isCodeWindowOpen().catch(() => false)) {
      if (quit) {
        window.alert('Dock the detached code editor before quitting Apex Local.');
      } else {
        await hideApexInBackground();
      }
      return;
    }
    if(current.label==='terminal-window'){
      try {const terminal=await terminalWindowState();if(terminal.canDock)await dockTerminalWindow();else {closing=true;await current.destroy();}}
      catch(error){window.alert(`Could not return the terminal to the app: ${String(error)}`);}
      return;
    }
    if(current.label==='browser-window'){
      try {const browser=await browserWindowState();if(browser?.canDock)await closeBrowserWindow();else {closing=true;await current.destroy();}}
      catch(error){window.alert(`Could not close the browser window: ${String(error)}`);}
      return;
    }
    const guard = new Event('app:before-close', { cancelable: true });
    window.dispatchEvent(guard);
    if (guard.defaultPrevented && !window.confirm('Discard unsaved code changes?')) return;
    const root = document.getElementById('root');
    if (root) root.inert = true;
    await flush();
    await flushOtherChatWindow();
    if (quit) {
      await exitApex();
      return;
    }
    if (current.label === 'main') {
      const browser = await browserWindowState();
      const terminal = await terminalWindowState();
      if (browser?.detached || terminal.detached) {
        await hideApexInBackground();
        if (root) root.inert = false;
        return;
      }
    }
    closing = true;
    await current.close();
  }
}

// Chờ cửa sổ chat lưu xong và phát tín hiệu đã đóng.
export async function flushOtherChatWindow() {
  const current = getCurrentWindow();
    if (current.label !== 'main' || !await detachedChatExists()) return;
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
            try { await closeDetachedChat(); } catch (error) { reject(error); }
          }).catch(reject);
        });
        await destroyed;
      } finally { if (timeout) clearTimeout(timeout); stopDestroyed?.(); }
    } catch (error) { await emit('app-flush-cancel'); throw error; } finally { stop?.(); }
  }
