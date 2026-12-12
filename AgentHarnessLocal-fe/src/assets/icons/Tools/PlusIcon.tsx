// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Kiểu SVG của React ===
import type { SVGProps } from 'react';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Icon thêm đính kèm dùng cùng registry và thông số UI ===
type PlusIconProps = SVGProps<SVGSVGElement>;

export function PlusIcon(props: PlusIconProps) {
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Nét bo tròn và màu kế thừa CSS chung ===
  return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" {...props}><path d="M12 5v14M5 12h14" /></svg>;
}
