// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Kiểu SVG của React ===
import type { SVGProps } from 'react';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Icon xóa theo cùng registry và thông số nét chung ===
type TrashIconProps = SVGProps<SVGSVGElement>;

export function TrashIcon(props: TrashIconProps) {
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Màu kế thừa từ menu để icon và chữ cùng đỏ ===
  return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" {...props}><path d="M3 6h18M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M5 6l1 13a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-13M10 10v7M14 10v7" /></svg>;
}
