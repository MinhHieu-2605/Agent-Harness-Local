// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Kiểu SVG của React ===
import type { SVGProps } from 'react';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Icon file thuần hiển thị theo quy ước registry ===
type FileIconProps = SVGProps<SVGSVGElement>;

export function FileIcon(props: FileIconProps) {
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Nét và màu kế thừa cấu hình UI chung ===
  return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" {...props}><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9l-6-6ZM14 3v6h6" /></svg>;
}
