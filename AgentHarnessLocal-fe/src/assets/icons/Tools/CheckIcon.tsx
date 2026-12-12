// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Kiểu SVG dùng chung ===
import type { SVGProps } from 'react';
export function CheckIcon(props: SVGProps<SVGSVGElement>) {
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Đánh dấu lựa chọn hiện tại ===
  return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" {...props}><path d="m5 12 4 4L19 6" /></svg>;
}
