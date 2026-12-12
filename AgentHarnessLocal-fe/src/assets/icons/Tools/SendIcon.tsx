// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Kiểu thuộc tính SVG của React ===
import type { SVGProps } from 'react';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Icon chat thuần hiển thị, dùng thông số nét chung ===
type SendIconProps = SVGProps<SVGSVGElement>;

export function SendIcon(props: SendIconProps) {
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Màu và kích thước kế thừa CSS/token ===
  return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" {...props}><path d="M12 19V5m-6 6 6-6 6 6" /></svg>;
}
