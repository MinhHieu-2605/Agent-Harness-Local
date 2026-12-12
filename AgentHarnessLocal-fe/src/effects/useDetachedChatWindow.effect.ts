// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Vòng đời cửa sổ trình duyệt, không giữ nghiệp vụ phiên ===
import { useEffect, useState } from 'react';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Container cùng origin để React chia sẻ dữ liệu thật ===
export interface DetachedChatTarget { sessionId: string; window: Window; container: HTMLElement; }
const WINDOW_FEATURES = 'popup,width=900,height=760';

export function useDetachedChatWindow() {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Chỉ giữ một cửa sổ tách trong mỗi app ===
  const [target, setTarget] = useState<DetachedChatTarget | null>(null);
  const [error, setError] = useState('');

  // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Dọn listener và cửa sổ khi đóng/unmount ===
  useEffect(() => {
    if (!target) return;
    function handleClosed() { setTarget(null); }
    function handleParentClosed() { target?.window.close(); }
    target.window.addEventListener('beforeunload', handleClosed);
    window.addEventListener('pagehide', handleParentClosed);
    return () => {
      target.window.removeEventListener('beforeunload', handleClosed);
      window.removeEventListener('pagehide', handleParentClosed);
      target.window.close();
    };
  }, [target]);

  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Chỉ mở sau thao tác người dùng ===
  function openWindow(sessionId: string) {
    setError('');
    if (window.desktop?.openChatWindow) {
      void window.desktop.openChatWindow(sessionId).catch(() => setError('Could not open the chat window. Please try again.'));
      return;
    }
    if (target && !target.window.closed && target.sessionId === sessionId) { target.window.focus(); return; }
    const child = window.open('about:blank', '_blank', WINDOW_FEATURES);
    if (!child) { setError('Could not open a new window. Please allow pop-up windows and try again.'); return; }
    try {
      child.document.title = 'Chat — Apex Local';
      child.document.documentElement.lang = 'en';
      document.querySelectorAll('link[rel="stylesheet"], style').forEach((style) => child.document.head.appendChild(style.cloneNode(true)));
      const container = child.document.createElement('div');
      container.className = 'detached-chat-root';
      child.document.body.appendChild(container);
      setTarget({ sessionId, window: child, container });
    } catch {
      child.close();
      setError('Could not open the chat window. Please try again.');
    }
  }
  return { target, error, openWindow };
}
