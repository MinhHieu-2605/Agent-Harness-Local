// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Vòng đời DOM của dialog dùng chung ===
import { exitDialogMotion } from './dialogMotion.effect';
import { animateUiMotion,cancelUiMotion } from './uiMotion.effect';
import { useLayoutEffect, useRef } from 'react';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Thứ tự tìm control nhận focus ban đầu ===
const INITIAL_FOCUS_SELECTOR = '[data-dialog-initial-focus], [autofocus], input:not([type="hidden"]), select, textarea';

export function useModalDialog() {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Tham chiếu dialog đang hiển thị ===
  const dialogRef = useRef<HTMLDialogElement>(null);
  // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Mở modal, đặt focus và đóng khi tháo component ===
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    void animateUiMotion(dialog,'dialog','enter');
    dialog.querySelector<HTMLElement>(INITIAL_FOCUS_SELECTOR)?.focus();
    return () => {exitDialogMotion(dialog);cancelUiMotion(dialog);dialog.close();};
  }, []);
  return dialogRef;
}
