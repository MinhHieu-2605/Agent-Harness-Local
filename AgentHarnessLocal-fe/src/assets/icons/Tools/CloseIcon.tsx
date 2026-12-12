// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Thuộc tính SVG nhận từ thành phần Icon dùng chung ===
import type { SVGProps } from 'react';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Icon thuần hiển thị, không chứa state hoặc nghiệp vụ ===
type CloseIconProps = SVGProps<SVGSVGElement>;

export function CloseIcon(props: CloseIconProps) {
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Giữ nguyên hình học; CSS chung điều khiển nét, màu và kích thước ===
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" {...props}>
      <path d="m6 6 12 12M18 6 6 18" />
    </svg>
  );
}
