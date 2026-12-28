// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Pointer/keyboard và ResizeObserver chỉ xử lý DOM ===
import { cancelUiMotion } from './uiMotion.effect';
import { createUiPaint } from './uiPaint.effect';
import { useEffect, useRef } from 'react';
import type { PanelLimits, PanelWidths, ResizablePanel } from '../config/panels.config';
import { resolvePanelWidths, resizePanel } from '../core/utils/panelResize.util';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Callback chỉ đóng giao diện, không xóa dữ liệu ===
type RightPanel = 'folder' | 'store' | 'execution';
interface ResizablePanelsOptions { rightPanel: RightPanel; chatOpen: boolean; folderOpen: boolean; folderPanelKey: string; onCloseChat: () => void; onCloseFolder: () => void; }
interface DragState { side: ResizablePanel; pointerId: number; startX: number; startWidth: number; maximum: number; handle: HTMLDivElement; }

export function useResizablePanels({ rightPanel, chatOpen, folderOpen, folderPanelKey, onCloseChat, onCloseFolder }: ResizablePanelsOptions) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Chiều rộng ưa thích giữ khi đóng hoặc đổi màn ===
  const shellRef = useRef<HTMLDivElement>(null);
  const chatHandleRef = useRef<HTMLDivElement>(null);
  const folderHandleRef = useRef<HTMLDivElement>(null);
  const preferredChat = useRef<number | undefined>(undefined);
  const preferredRight = useRef<Partial<Record<RightPanel, number>>>({});
  const callbacksRef = useRef({ onCloseChat, onCloseFolder });

  // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Listener có cleanup, pointer capture giữ kéo khi ra ngoài mép ===
  useEffect(() => { callbacksRef.current = { onCloseChat, onCloseFolder }; }, [onCloseChat, onCloseFolder]);
  useEffect(() => {
    const shell = shellRef.current;
    const chatHandle = chatHandleRef.current;
    const folderHandle = folderHandleRef.current;
    if (!shell || !chatHandle || !folderHandle) return;
    const style = getComputedStyle(shell);
    const token = (name: string) => Number.parseFloat(style.getPropertyValue(name));
    const defaults = { chat: token('--size-chat-panel'), folder: token(rightPanel === 'folder' ? '--size-folder-window' : '--size-memory-window') };
    const limits: PanelLimits = { min: token('--size-panel-min'), max: token('--size-panel-max'), collapse: token('--size-panel-collapse'), main: token('--size-main-min'), sidebar: token('--size-sidebar'), compact: token('--size-panel-compact') };
    const step = token('--size-panel-key-step');
    function setPreferred(side: ResizablePanel, width: number) {
      if (side === 'chat') preferredChat.current = width;
      else preferredRight.current[rightPanel] = width;
    }
    let widths: PanelWidths = { chat: 0, folder: 0 };
    let drag: DragState | null = null;

    function maximum(side: ResizablePanel) {
      const available = Math.max(0, shell!.clientWidth - limits.sidebar);
      const other = side === 'chat' ? widths.folder : widths.chat;
      const reserve = Math.min(limits.main, Math.max(0, available - other - limits.min));
      return Math.min(limits.max, Math.max(0, available - other - reserve));
    }
    function apply() {
      widths = resolvePanelWidths({
        chat: preferredChat.current ?? defaults.chat,
        folder: preferredRight.current[rightPanel] ?? defaults.folder,
      }, chatOpen, folderOpen, shell!.clientWidth, limits);
      shell!.style.setProperty('--chat-panel-width', `${widths.chat}px`);
      shell!.style.setProperty('--folder-window-width', `${widths.folder}px`);
      for (const [side, handle] of [['chat', chatHandle], ['folder', folderHandle]] as const) {
        handle!.setAttribute('aria-valuemin', `${Math.min(limits.min, widths[side])}`);
        handle!.setAttribute('aria-valuemax', `${maximum(side)}`);
        handle!.setAttribute('aria-valuenow', `${Math.round(widths[side])}`);
      }
    }
    const painting=createUiPaint(apply);
    function stop() {
      painting.flush();
      const current = drag;
      if(current)void shell!.offsetWidth;
      drag = null;
      shell!.classList.remove('is-resizing-panels');
      if (current?.handle.hasPointerCapture(current.pointerId)) current.handle.releasePointerCapture(current.pointerId);
    }
    function close(side: ResizablePanel) {
      stop();
      if (side === 'chat') callbacksRef.current.onCloseChat();
      else callbacksRef.current.onCloseFolder();
    }
    function begin(event: PointerEvent) {
      if (event.button !== 0 || !event.isPrimary) return;
      const handle = event.currentTarget as HTMLDivElement;
      const side = handle === chatHandle ? 'chat' : 'folder';
      if (!widths[side]) return;
      event.preventDefault();
      // Bắt đầu kéo từ kích thước đang thấy, không để tween tiếp tục điều khiển panel.
      for(const pane of ['chat','folder'] as const){const element=shell!.querySelector<HTMLElement>(pane==='chat'?'.chat-panel':'.folder-window');if(element&&widths[pane]){setPreferred(pane,element.getBoundingClientRect().width);cancelUiMotion(element,false);}}
      shell!.classList.add('is-resizing-panels');apply();
      drag = { side, pointerId: event.pointerId, startX: event.clientX, startWidth: widths[side], maximum: maximum(side), handle };
      handle.setPointerCapture(event.pointerId);
      handle.focus();
      shell!.classList.add('is-resizing-panels');
    }
    function move(event: PointerEvent) {
      if (!drag || event.pointerId !== drag.pointerId) return;
      const result = resizePanel(drag.startWidth, event.clientX - drag.startX, drag.side, drag.maximum, limits);
      if (result.close) { close(drag.side); return; }
      setPreferred(drag.side, result.width);
      painting.request();
    }
    function end(event: PointerEvent) { if (drag?.pointerId === event.pointerId) stop(); }
    function keydown(event: KeyboardEvent) {
      const side = event.currentTarget === chatHandle ? 'chat' : 'folder';
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'Enter'].includes(event.key)) return;
      event.preventDefault();
      if (event.key === 'Home') { close(side); return; }
      const delta = event.key === 'ArrowLeft' ? -step : step;
      if (event.key === 'Enter') setPreferred(side, defaults[side]);
      else {
        const result = resizePanel(widths[side], delta, side, maximum(side), limits);
        setPreferred(side, result.width);
      }
      apply();
    }
    apply();
    const observer = new ResizeObserver(() => { stop(); apply(); });
    observer.observe(shell);
    for (const handle of [chatHandle, folderHandle]) {
      handle.addEventListener('pointerdown', begin);
      handle.addEventListener('keydown', keydown);
      handle.addEventListener('lostpointercapture', stop);
    }
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', end);
    document.addEventListener('pointercancel', end);
    window.addEventListener('blur', stop);
    return () => {
      stop(); painting.cancel();observer.disconnect();
      for (const handle of [chatHandle, folderHandle]) {
        handle.removeEventListener('pointerdown', begin);
        handle.removeEventListener('keydown', keydown);
        handle.removeEventListener('lostpointercapture', stop);
      }
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', end);
      document.removeEventListener('pointercancel', end);
      window.removeEventListener('blur', stop);
      shell.style.removeProperty('--chat-panel-width');
      shell.style.removeProperty('--folder-window-width');
    };
  }, [chatOpen, folderOpen, folderPanelKey, rightPanel]);
  return { shellRef, chatHandleRef, folderHandleRef };
}
