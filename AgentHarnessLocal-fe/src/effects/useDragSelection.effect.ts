import { useRef } from 'react';
import type { DragEvent, MouseEvent, PointerEvent } from 'react';

interface DragSelection {
  pointerId: number;
  start: HTMLElement;
  initialSelection: ReadonlySet<string>;
  select: boolean;
  last?: HTMLElement;
}

function selectionRow(area: HTMLElement, target: EventTarget | null) {
  if (!(target instanceof Element)) return;
  const row = target.closest('[data-selection-target]')?.closest<HTMLElement>('[data-selection-id]');
  return row && area.contains(row) ? row : undefined;
}

export function useDragSelection(
  enabled: boolean,
  selectedIds: ReadonlySet<string>,
  replaceSelection: (ids: ReadonlySet<string>) => void,
) {
  const gesture = useRef<DragSelection | null>(null);
  const suppressClick = useRef(false);

  function onPointerDown(event: PointerEvent<HTMLElement>) {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    gesture.current = null;
    suppressClick.current = false;
    if (!enabled) return;
    const start = selectionRow(event.currentTarget, event.target);
    const id = start?.dataset.selectionId;
    if (!start || !id) return;
    gesture.current = {
      pointerId: event.pointerId, start, initialSelection: selectedIds,
      select: !selectedIds.has(id),
    };
  }

  function onPointerMove(event: PointerEvent<HTMLElement>) {
    const drag = gesture.current;
    if (!enabled || !drag || drag.pointerId !== event.pointerId) return;
    if (!(event.buttons & 1)) {
      gesture.current = null;
      return;
    }

    const area = event.currentTarget;
    const target = selectionRow(area, area.ownerDocument.elementFromPoint(event.clientX, event.clientY));
    if (!target || target === drag.last || (!drag.last && target === drag.start)) return;

    const rows = Array.from(area.querySelectorAll<HTMLElement>('[data-selection-id]'))
      .filter(row => row.getClientRects().length > 0);
    const start = rows.indexOf(drag.start);
    const end = rows.indexOf(target);
    if (start < 0 || end < 0) return;
    if (!drag.last) area.setPointerCapture(event.pointerId);
    drag.last = target;
    suppressClick.current = true;
    const next = new Set(drag.initialSelection);
    for (const row of rows.slice(Math.min(start, end), Math.max(start, end) + 1)) {
      const id = row.dataset.selectionId;
      if (!id) continue;
      if (drag.select) next.add(id);
      else next.delete(id);
    }
    replaceSelection(next);
  }

  function stop(event: PointerEvent<HTMLElement>) {
    if (gesture.current?.pointerId === event.pointerId) gesture.current = null;
  }

  function onDragStartCapture(event: DragEvent<HTMLElement>) {
    if (enabled && (gesture.current || selectionRow(event.currentTarget, event.target))) {
      // Native WebKit drag can take over the pointer and cancel range selection.
      event.preventDefault();
    }
  }

  function onClickCapture(event: MouseEvent<HTMLElement>) {
    if (!enabled || !suppressClick.current || event.detail === 0) return;
    suppressClick.current = false;
    event.preventDefault();
    event.stopPropagation();
  }

  return {
    onPointerDown, onPointerMove, onPointerUp: stop, onPointerCancel: stop,
    onLostPointerCapture: stop, onDragStartCapture, onClickCapture,
  };
}
