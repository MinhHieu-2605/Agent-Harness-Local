// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Thuộc tính SVG dùng chung ===
import type { SVGProps } from 'react';

export function KeyboardIcon(props: SVGProps<SVGSVGElement>) {
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Kế thừa màu và kích thước icon từ UI ===
  return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" {...props}>
    <rect x="3" y="6" width="18" height="12" rx="2.5" />
    <path d="M7 10h.01m3.3 0h.01m3.4 0h.01m3.3 0h.01M7 14h.01m3.3 0h6.7" />
  </svg>;
}
