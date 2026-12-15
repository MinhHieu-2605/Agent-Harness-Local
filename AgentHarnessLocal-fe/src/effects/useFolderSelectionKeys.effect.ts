import { useEffect, useRef } from 'react';

const TEXT_CONTROL = 'input, textarea, select, [contenteditable]:not([contenteditable="false"]), .xterm, .code-document, [role="textbox"]';

export function useFolderSelectionKeys(
  enabled: boolean,
  onSelectAll: () => void,
  onDelete: () => boolean,
  onClear: () => boolean,
  onClipboard: (key: string) => boolean,
) {
  const scroll = useRef<HTMLDivElement>(null);
  const pointerInside = useRef(false);
  const actions = useRef({ onSelectAll, onDelete, onClear, onClipboard });
  actions.current = { onSelectAll, onDelete, onClear, onClipboard };

  useEffect(() => {
    if (!enabled) {
      pointerInside.current = false;
      return;
    }
    function keydown(event: KeyboardEvent) {
      const area = scroll.current;
      const target = event.target;
      if (!area || !area.getClientRects().length || !(target instanceof Element) || event.defaultPrevented
        || target.closest(TEXT_CONTROL) || document.querySelector('dialog[open], .ui-action-menu:popover-open, .option-menu:popover-open')
        || (!pointerInside.current && !area.contains(target))) return;

      if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey) {
        const key = event.key.toLowerCase();
        if (key === 'a') {
          window.getSelection()?.removeAllRanges();
          actions.current.onSelectAll();
        } else if (!actions.current.onClipboard(key)) return;
        area.focus({ preventScroll: true });
      } else {
        if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
        const handled = event.key === 'Delete' && actions.current.onDelete()
          || event.key === 'Escape' && actions.current.onClear();
        if (!handled) return;
      }

      event.preventDefault();
      event.stopPropagation();
    }
    document.addEventListener('keydown', keydown, true);
    return () => document.removeEventListener('keydown', keydown, true);
  }, [enabled]);

  return { scroll, pointerInside };
}
