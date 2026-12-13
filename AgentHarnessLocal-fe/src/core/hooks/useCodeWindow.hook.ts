// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Cửa sổ chính giữ nguồn sự thật của Code ===
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { CodeWindowAction, CodeWindowSnapshot } from '../../config/codeWindow.config';
import { canDetachCode, dockCodeWindow, isCodeWindowOpen, onCodeWindowAction,
  onCodeWindowClosed, openCodeWindow, publishCodeWindow } from '../../api/codeWindow.api';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Cửa sổ rời không tự truy cập hệ thống tệp ===
type EditorState = Omit<CodeWindowSnapshot, 'revision' | 'acknowledgedEdit'>;
type EditorAction = Exclude<CodeWindowAction, { kind: 'dock' }>;

export function useCodeWindow(editor: EditorState, handleAction: (action: EditorAction) => void, handleDock: () => void) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Theo dõi vòng đời và hàng đợi snapshot ===
  const available = canDetachCode();
  const [detached, setDetached] = useState(false);
  const [error, setError] = useState('');
  const [acknowledgedEdit, setAcknowledgedEdit] = useState(0);
  const revision = useRef(Date.now() * 1000);
  const callbacks = useRef({ handleAction, handleDock });
  const queued = useRef<CodeWindowSnapshot | null>(null);
  const publishing = useRef(false);

  // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Nhận các thao tác theo thứ tự renderer gửi ===
  useLayoutEffect(() => { callbacks.current = { handleAction, handleDock }; }, [handleAction, handleDock]);
  useEffect(() => {
    if (!available) return;
    let active = true;
    let closed = false;
    const report = (failure: unknown) => { if (active) setError(String(failure)); };
    const stopClose = onCodeWindowClosed(() => {
      if (!active) return;
      closed = true;
      queued.current = null;
      setDetached(false);
    });
    const stopAction = onCodeWindowAction(action => {
      if (!active) return;
      if (action.kind === 'dock') {
        callbacks.current.handleDock();
        void dockCodeWindow().catch(report);
        return;
      }
      // Đồng bộ bản nháp trước khi thao tác Save kế tiếp chạy trên renderer chính.
      flushSync(() => {
        callbacks.current.handleAction(action);
        if (action.kind === 'edit') setAcknowledgedEdit(action.sequence);
      });
    });
    void Promise.all([stopClose, stopAction]).then(() => isCodeWindowOpen()).then(value => {
      if (active && !closed && value) setDetached(true);
    }).catch(report);
    return () => {
      active = false;
      void stopClose.then(stop => stop()).catch(() => {});
      void stopAction.then(stop => stop()).catch(() => {});
    };
  }, [available]);

  const { files, activeId, mode } = editor;
  useEffect(() => {
    if (!detached) return;
    queued.current = { files, activeId, mode, revision: ++revision.current, acknowledgedEdit };
    if (publishing.current) return;
    publishing.current = true;
    async function sendLatest() {
      try {
        while (queued.current) {
          const snapshot = queued.current;
          queued.current = null;
          try { await publishCodeWindow(snapshot); }
          catch (failure) { setError(String(failure)); }
        }
      } finally { publishing.current = false; }
    }
    void sendLatest();
  }, [files, activeId, mode, detached, acknowledgedEdit]);

  // === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Mở cửa sổ rời hoặc đưa cửa sổ đang có lên ===
  async function detach() {
    setError('');
    try {
      await openCodeWindow();
      setDetached(true);
    } catch (failure) { setError(String(failure)); }
  }

  return { available, detached, detach, error };
}
