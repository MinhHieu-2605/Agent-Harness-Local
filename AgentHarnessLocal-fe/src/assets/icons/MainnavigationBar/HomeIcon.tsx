// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Kiểu thuộc tính SVG của React ===
import type { SVGProps } from 'react';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Thuộc tính hiển thị nhận từ Icon dùng chung ===
type HomeIconProps = SVGProps<SVGSVGElement>;

export function HomeIcon(props: HomeIconProps) {
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Hình học icon; màu, nét và fill do CSS chung điều khiển ===
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" {...props}>
      <path fillRule="evenodd" clipRule="evenodd" d="M10.78 2.72a2.4 2.4 0 0 1 2.44 0l7 4.12A2.6 2.6 0 0 1 21.5 9.1v10.65A2.25 2.25 0 0 1 19.25 22H15a1.5 1.5 0 0 1-1.5-1.5V15h-3v5.5A1.5 1.5 0 0 1 9 22H4.75a2.25 2.25 0 0 1-2.25-2.25V9.1a2.6 2.6 0 0 1 1.28-2.26z" />
    </svg>
  );
}
