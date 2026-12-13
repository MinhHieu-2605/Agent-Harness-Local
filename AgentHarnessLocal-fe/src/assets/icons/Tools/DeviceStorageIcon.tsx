// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Thuộc tính SVG dùng chung ===
import type { SVGProps } from 'react';

export function DeviceStorageIcon(props: SVGProps<SVGSVGElement>) {
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Kế thừa màu và kích thước icon từ UI ===
  return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" {...props}>
    <path d="m4 13 2.4-6.2A2 2 0 0 1 8.3 5.5h7.4a2 2 0 0 1 1.9 1.3L20 13" />
    <rect x="4" y="12" width="16" height="6.5" rx="2" />
    <path d="M7.5 15.25h.01m3.5 0h.01" />
  </svg>;
}
