// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Thuộc tính SVG nhận từ thành phần Icon dùng chung ===
import type { SVGProps } from 'react';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Icon thuần hiển thị, không chứa state hoặc nghiệp vụ ===
type PinIconProps = SVGProps<SVGSVGElement>;

export function PinIcon(props: PinIconProps) {
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Giữ nguyên hình học; CSS chung điều khiển nét, màu và kích thước ===
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" {...props}>
      <path d="m8 3 8 0-1 6 4 4v2H5v-2l4-4-1-6M12 15v6" />
    </svg>
  );
}
