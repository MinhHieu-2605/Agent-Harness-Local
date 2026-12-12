// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Thuộc tính SVG dùng chung ===
import type { SVGProps } from 'react';
export function StarIcon(props:SVGProps<SVGSVGElement>) {
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Dấu sao dùng nét và màu token, fill theo trạng thái ===
  return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" {...props}><path d="m12 3 2.8 5.7 6.3.9-4.6 4.5 1.1 6.3-5.6-3-5.6 3 1.1-6.3L2.9 9.6l6.3-.9Z" /></svg>;
}
