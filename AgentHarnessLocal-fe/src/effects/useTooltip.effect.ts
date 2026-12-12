// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Tooltip là hiệu ứng DOM, không chứa dữ liệu nghiệp vụ ===
import { useEffect } from 'react';
import type { RefObject } from 'react';
import { getTooltipPosition } from '../core/utils/tooltipPosition.util';
import { TOOLTIP_CONFIG } from '../config/tooltip.config';

export function useTooltip(ref: RefObject<HTMLDivElement | null>, id: string) {
  // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Một bộ listener cho mỗi cửa sổ; cleanup cả timer và ARIA ===
  useEffect(() => {
    const tooltip = ref.current;
    if (!tooltip) return;
    const doc = tooltip.ownerDocument;
    const win = doc.defaultView!;
    let current: Element | null = null;
    let timer: number | undefined;
    function hide() {
      win.clearTimeout(timer);
      if (current) {
        const descriptions = (current.getAttribute('aria-describedby') ?? '').split(/\s+/).filter((value) => value && value !== id);
        if (descriptions.length) current.setAttribute('aria-describedby', descriptions.join(' ')); else current.removeAttribute('aria-describedby');
      }
      current = null;
      if (tooltip!.isConnected && tooltip!.matches(':popover-open') && !win.closed) tooltip!.hidePopover();
    }
    function targetFor(event: Event) {
      const target = event.target as Element | null;
      return target?.closest?.('[data-tooltip], button[aria-label], a[aria-label], [role="button"][aria-label]') ?? null;
    }
    function show(target: Element | null) {
      if (target === current) return;
      hide();
      const text = target?.getAttribute('data-tooltip') ?? target?.getAttribute('aria-label');
      if (!target || !text?.trim()) return;
      current = target;
      timer = win.setTimeout(() => {
        if (win.closed || !target.isConnected || !target.getClientRects().length) { hide(); return; }
        tooltip!.textContent = text;
        tooltip!.showPopover();
        const anchor = target.getBoundingClientRect();
        const box = tooltip!.getBoundingClientRect();
        const { x, y } = getTooltipPosition(anchor, box, { width: win.innerWidth, height: win.innerHeight });
        tooltip!.style.setProperty('--tooltip-x', `${x}px`);
        tooltip!.style.setProperty('--tooltip-y', `${y}px`);
        const descriptions = new Set((target.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean));
        descriptions.add(id); target.setAttribute('aria-describedby', [...descriptions].join(' '));
      }, TOOLTIP_CONFIG.delay);
    }
    function over(event: Event) { show(targetFor(event)); }
    function out(event: Event) {
      const related = (event as PointerEvent).relatedTarget as Node | null;
      if (current && related && current.contains(related)) return;
      hide();
    }
    function keydown(event: KeyboardEvent) { if (event.key === 'Escape') hide(); }
    doc.addEventListener('pointerover', over, true);
    doc.addEventListener('pointerout', out, true);
    doc.addEventListener('focusin', over, true);
    doc.addEventListener('focusout', hide, true);
    doc.addEventListener('pointerdown', hide, true);
    doc.addEventListener('keydown', keydown, true);
    doc.addEventListener('scroll', hide, true);
    win.addEventListener('resize', hide);
    win.addEventListener('blur', hide);
    return () => {
      hide();
      doc.removeEventListener('pointerover', over, true);
      doc.removeEventListener('pointerout', out, true);
      doc.removeEventListener('focusin', over, true);
      doc.removeEventListener('focusout', hide, true);
      doc.removeEventListener('pointerdown', hide, true);
      doc.removeEventListener('keydown', keydown, true);
      doc.removeEventListener('scroll', hide, true);
      win.removeEventListener('resize', hide);
      win.removeEventListener('blur', hide);
    };
  }, [ref, id]);
}
