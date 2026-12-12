// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Kiểu SVG của React ===
import type { SVGProps } from 'react';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Icon chế độ quyền thuần hiển thị ===
type WarningIconProps = SVGProps<SVGSVGElement>;

export function WarningIcon(props: WarningIconProps) {
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Màu và nét kế thừa control, không hardcode trong SVG ===
  return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" {...props}><path d="M10.3 4.1a2 2 0 0 1 3.4 0l8.1 14a2 2 0 0 1-1.7 3H3.9a2 2 0 0 1-1.7-3l8.1-14ZM12 9v5M12 17h.01" /></svg>;
}
