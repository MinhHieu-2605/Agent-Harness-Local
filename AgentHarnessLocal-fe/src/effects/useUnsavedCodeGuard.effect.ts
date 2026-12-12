// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Vòng đời đóng/reload cửa sổ ===
import { useEffect } from 'react';

export function useUnsavedCodeGuard(hasUnsavedChanges: boolean) {
  // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Chỉ chặn khi có bản sửa hoặc Save chưa kết thúc ===
  useEffect(() => {
    if (!hasUnsavedChanges) return;
    function beforeUnload(event: BeforeUnloadEvent) { event.preventDefault(); event.returnValue = 'Unsaved code changes'; }
    function guard(event: Event) { event.preventDefault(); }
    window.addEventListener('app:before-close', guard);
    window.addEventListener('beforeunload', beforeUnload);
    return () => { window.removeEventListener('beforeunload', beforeUnload); window.removeEventListener('app:before-close', guard); };
  }, [hasUnsavedChanges]);
}
