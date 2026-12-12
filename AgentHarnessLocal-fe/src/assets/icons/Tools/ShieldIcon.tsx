// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Kiểu thuộc tính SVG của React ===
import type { SVGProps } from 'react';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Icon chat thuần hiển thị, dùng thông số nét chung ===
type ShieldIconProps = SVGProps<SVGSVGElement>;

export function ShieldIcon(props: ShieldIconProps) {
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Màu và kích thước kế thừa CSS/token ===
  return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" {...props}><path d="M12 3 4 6v5c0 5 3.5 8 8 10 4.5-2 8-5 8-10V6l-8-3Z" /></svg>;
}
