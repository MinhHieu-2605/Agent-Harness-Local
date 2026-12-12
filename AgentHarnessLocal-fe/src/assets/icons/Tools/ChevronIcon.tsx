// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Thuộc tính SVG nhận từ thành phần Icon dùng chung ===
import type { SVGProps } from 'react';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Icon thuần hiển thị, không chứa state hoặc nghiệp vụ ===
type ChevronIconProps = SVGProps<SVGSVGElement>;

export function ChevronIcon(props: ChevronIconProps) {
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Giữ nguyên hình học; CSS chung điều khiển nét, màu và kích thước ===
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" {...props}>
      <path d="m9 5 7 7-7 7" />
    </svg>
  );
}
