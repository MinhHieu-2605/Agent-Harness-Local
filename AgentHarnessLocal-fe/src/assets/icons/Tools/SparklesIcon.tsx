// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Kiểu SVG của React ===
import type { SVGProps } from 'react';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Icon chế độ quyền thuần hiển thị ===
type SparklesIconProps = SVGProps<SVGSVGElement>;

export function SparklesIcon(props: SparklesIconProps) {
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Màu và nét kế thừa control, không hardcode trong SVG ===
  return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" {...props}><path d="m12 3 2.3 6.7L21 12l-6.7 2.3L12 21l-2.3-6.7L3 12l6.7-2.3L12 3ZM20 2v4M18 4h4" /></svg>;
}
