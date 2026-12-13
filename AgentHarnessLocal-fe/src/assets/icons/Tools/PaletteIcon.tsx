// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Thuộc tính SVG dùng chung ===
import type { SVGProps } from 'react';

export function PaletteIcon(props: SVGProps<SVGSVGElement>) {
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Kế thừa màu và kích thước icon từ UI ===
  return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" {...props}>
    <path d="M12.1 3.5a8.5 8.5 0 1 0 .1 17c2 0 2.5-1.9 1.5-3.1-.8-1 .1-2.4 1.4-2.4h2a3.6 3.6 0 0 0 3.5-3.7c-.1-4.6-3.8-7.8-8.5-7.8Z" />
    <path d="M7.6 12.5h.01M9 8.4h.01m4-.9h.01m3.5 2.8h.01" />
  </svg>;
}
