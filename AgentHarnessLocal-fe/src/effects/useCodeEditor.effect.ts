// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Đồng bộ viewport và phím editor, không gọi filesystem ===
import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { indentCode } from '../core/utils/indentCode.util';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Callback dữ liệu do component truyền xuống ===
interface CodeEditorOptions { highlightRef: RefObject<HTMLElement | null>; editorRef: RefObject<HTMLTextAreaElement | null>; gutterRef: RefObject<HTMLPreElement | null>; viewRef: RefObject<HTMLDivElement | null>; ready: boolean; active: boolean; mode: 'view' | 'edit'; onChange: (value: string) => void; onSave: () => void; }

export function useCodeEditor({ editorRef, highlightRef, gutterRef, viewRef, ready, active, mode, onChange, onSave }: CodeEditorOptions) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Callback mới nhất không làm đăng ký listener mỗi lần gõ ===
  const callbacks = useRef({ onChange, onSave });
  const previousMode = useRef(mode);
  // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Listener và focus chỉ hoạt động trên editor đang có thật ===
  useEffect(() => { callbacks.current = { onChange, onSave }; }, [onChange, onSave]);
  useEffect(() => {
    const editor = editorRef.current;
    const gutter = gutterRef.current;
    if (!ready || !editor || !gutter) return;
    function syncScroll() {
      gutter!.scrollTop = editor!.scrollTop;
      highlightRef.current?.style.setProperty('--code-scroll-x', `${-editor!.scrollLeft}px`);
      highlightRef.current?.style.setProperty('--code-scroll-y', `${-editor!.scrollTop}px`);
    }
    function keydown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); callbacks.current.onSave(); return; }
      if (event.key !== 'Tab' || event.ctrlKey || event.metaKey || event.altKey) return;
      event.preventDefault();
      const result = indentCode(editor!.value, editor!.selectionStart, editor!.selectionEnd, event.shiftKey);
      editor!.value = result.value;
      callbacks.current.onChange(result.value);
      editor!.setSelectionRange(result.start, result.end);
    }
    editor.addEventListener('scroll', syncScroll);
    editor.addEventListener('keydown', keydown);
    return () => { editor.removeEventListener('scroll', syncScroll); editor.removeEventListener('keydown', keydown); };
  }, [ready, editorRef, gutterRef, highlightRef]);
  useEffect(() => {
    const editor = editorRef.current;
    const gutter = gutterRef.current;
    const view = viewRef.current;
    if (!ready || !active || !editor || !view || !gutter) return;
    if (mode !== previousMode.current) {
      if (mode === 'edit') { editor.focus({ preventScroll: true }); editor.scrollTop = view.scrollTop; editor.scrollLeft = view.scrollLeft; gutter.scrollTop = editor.scrollTop;
        highlightRef.current?.style.setProperty('--code-scroll-x', `${-editor.scrollLeft}px`);
        highlightRef.current?.style.setProperty('--code-scroll-y', `${-editor.scrollTop}px`);
      }
      else { view.scrollTop = editor.scrollTop; view.scrollLeft = editor.scrollLeft; }
    }
    previousMode.current = mode;
  }, [ready, active, mode, editorRef, gutterRef, viewRef, highlightRef]);
}
