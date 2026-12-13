// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Thuộc tính SVG dùng chung ===
import type { SVGProps } from 'react';

export function ChipIcon(props: SVGProps<SVGSVGElement>) {
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Kế thừa màu và kích thước icon từ UI ===
  return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" {...props}>
    <rect x="6" y="6" width="12" height="12" rx="2" />
    <rect x="9.5" y="9.5" width="5" height="5" rx=".75" />
    <path d="M9 3.5V6m6-2.5V6M9 18v2.5m6-2.5v2.5M3.5 9H6m-2.5 6H6m12-6h2.5M18 15h2.5" />
  </svg>;
}
