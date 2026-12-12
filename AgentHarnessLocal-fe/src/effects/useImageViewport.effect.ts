// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Hiệu ứng chung cho mọi định dạng ảnh ===
import { createUiPaint } from './uiPaint.effect';
import { useEffect } from 'react';
import type { RefObject } from 'react';
import { IMAGE_VIEWPORT } from '../config/image-viewport.config';
import { panImage, zoomImage } from '../core/utils/imageViewport.util';

export function useImageViewport(viewportRef: RefObject<HTMLDivElement | null>, imageRef: RefObject<HTMLImageElement | null>, src: string) {
  // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Wheel non-passive; pointer capture và mọi listener có cleanup ===
  useEffect(() => {
    const viewport = viewportRef.current, image = imageRef.current;
    if (!viewport || !image) return;
    const win = viewport.ownerDocument.defaultView!;
    let view = { scale: 1, x: 0, y: 0 };
    let drag: { id: number; x: number; y: number } | null = null;
    const painting=createUiPaint(paintNow);
    function paint(){painting.request();}
    function paintNow() {
      image!.style.setProperty('--image-scale', String(view.scale));
      image!.style.setProperty('--image-x', `${view.x}px`);
      image!.style.setProperty('--image-y', `${view.y}px`);
    }
    function ready() { return image!.complete && image!.naturalWidth > 0; }
    function reset() { view = { scale: 1, x: 0, y: 0 }; paint(); }
    function wheel(event: WheelEvent) {
      if (!ready()) return;
      event.preventDefault();
      const bounds = viewport!.getBoundingClientRect();
      const units = event.deltaMode === 1 ? IMAGE_VIEWPORT.linePixels : event.deltaMode === 2 ? bounds.height : 1;
      view = zoomImage(view, { x: event.clientX - bounds.left - bounds.width / 2, y: event.clientY - bounds.top - bounds.height / 2 }, event.deltaY * units);
      paint();
    }
    function down(event: PointerEvent) {
      if (event.button !== 0 || drag || !ready()) return;
      event.preventDefault();
      viewport!.setPointerCapture(event.pointerId);
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
      viewport!.classList.add('is-panning');
    }
    function move(event: PointerEvent) {
      if (!drag || drag.id !== event.pointerId) return;
      view = panImage(view, event.clientX - drag.x, event.clientY - drag.y);
      drag.x = event.clientX; drag.y = event.clientY; paint();
    }
    function finish() {
      painting.flush();
      const id = drag?.id; drag = null;
      viewport!.classList.remove('is-panning');
      if (id !== undefined && viewport!.hasPointerCapture(id)) viewport!.releasePointerCapture(id);
    }
    function end(event: PointerEvent) { if (drag?.id === event.pointerId) finish(); }
    reset();
    viewport.addEventListener('wheel', wheel, { passive: false });
    viewport.addEventListener('pointerdown', down);
    viewport.addEventListener('pointermove', move);
    viewport.addEventListener('pointerup', end);
    viewport.addEventListener('pointercancel', end);
    viewport.addEventListener('lostpointercapture', end);
    viewport.addEventListener('dblclick', reset);
    win.addEventListener('blur', finish);
    return () => {
      painting.cancel();finish();
      viewport.removeEventListener('wheel', wheel);
      viewport.removeEventListener('pointerdown', down);
      viewport.removeEventListener('pointermove', move);
      viewport.removeEventListener('pointerup', end);
      viewport.removeEventListener('pointercancel', end);
      viewport.removeEventListener('lostpointercapture', end);
      viewport.removeEventListener('dblclick', reset);
      win.removeEventListener('blur', finish);
    };
  }, [viewportRef, imageRef, src]);
}
