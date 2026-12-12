// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Thuộc tính SVG dùng chung ===
import type { SVGProps } from 'react';

export function ArchiveIcon(props: SVGProps<SVGSVGElement>) {
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Hình học icon; màu và kích thước lấy từ CSS ===
  return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" {...props}><rect x="3" y="3" width="18" height="5" rx="2" /><path d="M5 8v11a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8M10 12h4" /></svg>;
}
