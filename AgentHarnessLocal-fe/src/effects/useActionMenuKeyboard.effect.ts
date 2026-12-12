// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Điều khiển focus/phím tắt trong menu, không xử lý dữ liệu ===
import { useEffect } from 'react';
import type { RefObject } from 'react';

export function useActionMenuKeyboard(menuRef: RefObject<HTMLDivElement | null>, triggerRef: RefObject<HTMLButtonElement | null>, isOpen: boolean) {
  // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Listener chỉ tồn tại khi mở menu và được dọn lúc đóng ===
  useEffect(() => {
    const menu = menuRef.current;
    const trigger = triggerRef.current;
    if (!isOpen || !menu || !trigger) return;
    const menuDocument = menu.ownerDocument;
    function visibleItems() {
      return Array.from(menu!.querySelectorAll<HTMLElement>('button:not(:disabled), summary')).filter((item) => item.getClientRects().length > 0);
    }
    const initial = visibleItems();
    (initial.find((item) => item.getAttribute('aria-pressed') === 'true' || item.getAttribute('aria-checked') === 'true') ?? initial[0])?.focus();
    function keydown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (!target || (!menu!.contains(target) && target !== trigger)) return;
      if (target.closest('input, textarea, select, [contenteditable="true"]') || event.ctrlKey || event.metaKey || event.altKey) return;
      const items = visibleItems();
      const index = items.indexOf(menuDocument.activeElement as HTMLElement);
      if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
        event.preventDefault();
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
        items[next]?.focus();
      } else if (event.key === 'Escape') {
        event.preventDefault();
        menu!.hidePopover(); trigger!.focus();
      } else if (event.key === 'ArrowRight' && target.tagName === 'SUMMARY') {
        event.preventDefault();
        const details = target.parentElement as HTMLDetailsElement;
        details.open = true;
        details.querySelector<HTMLElement>('button:not(:disabled)')?.focus();
      } else if (event.key === 'ArrowLeft') {
        const details = target.closest('details');
        if (details?.open) { event.preventDefault(); details.open = false; details.querySelector('summary')?.focus(); }
      } else if (event.key.length === 1) {
        const action = items.find((item) => item.dataset.shortcut?.toLowerCase() === event.key.toLowerCase());
        if (action) { event.preventDefault(); action.click(); }
      }
    }
    menuDocument.addEventListener('keydown', keydown);
    return () => {
      menuDocument.removeEventListener('keydown', keydown);
      menu.querySelectorAll('details[open]').forEach((details) => { (details as HTMLDetailsElement).open = false; });
    };
  }, [isOpen, menuRef, triggerRef]);
}
