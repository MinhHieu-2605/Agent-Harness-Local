// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Đo vùng composer bằng DOM, không tính dữ liệu nghiệp vụ ===
import { useEffect, useRef } from 'react';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Dung sai pixel khi kiểm tra vị trí cuối vùng cuộn ===
const SCROLL_END_TOLERANCE = 1;

export function useFloatingComposer() {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Cửa sổ, vùng cuộn và lớp composer nổi ===
  const windowRef = useRef<HTMLElement>(null);
  const composerRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Đo chiều cao thực; chỉ ghim cuối nếu trước đó đã ở cuối ===
  useEffect(() => {
    const container = windowRef.current;
    const composer = composerRef.current;
    const scroll = scrollRef.current;
    if (!container || !composer || !scroll) return;
    const measure = () => {
      if (!container.getClientRects().length) return;
      const wasAtEnd = scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop <= SCROLL_END_TOLERANCE;
      container.style.setProperty('--chat-composer-space', `${composer.getBoundingClientRect().height}px`);
      if (wasAtEnd) scroll.scrollTop = scroll.scrollHeight;
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(composer);
    return () => {
      observer.disconnect();
      container.style.removeProperty('--chat-composer-space');
    };
  }, []);

  return { windowRef, composerRef, scrollRef };
}
