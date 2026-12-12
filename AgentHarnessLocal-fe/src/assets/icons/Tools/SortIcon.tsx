// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Thuộc tính SVG nhận từ thành phần Icon dùng chung ===
import type { SVGProps } from 'react';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Icon thuần hiển thị, không chứa state hoặc nghiệp vụ ===
type SortIconProps = SVGProps<SVGSVGElement>;

export function SortIcon(props: SortIconProps) {
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Giữ nguyên hình học; CSS chung điều khiển nét, màu và kích thước ===
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" {...props}>
      <path d="M4.5 4.5h15a1 1 0 0 1 .74 1.67L14 13.1v5.7a.8.8 0 0 1-1.16.72l-2.4-1.2a.8.8 0 0 1-.44-.72v-4.5L3.76 6.17A1 1 0 0 1 4.5 4.5Z" />
    </svg>
  );
}
