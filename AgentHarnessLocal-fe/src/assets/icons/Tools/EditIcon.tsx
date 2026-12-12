// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Thuộc tính SVG nhận từ thành phần Icon dùng chung ===
import type { SVGProps } from 'react';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Icon thuần hiển thị, không chứa state hoặc nghiệp vụ ===
type EditIconProps = SVGProps<SVGSVGElement>;

export function EditIcon(props: EditIconProps) {
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Giữ nguyên hình học; CSS chung điều khiển nét, màu và kích thước ===
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" {...props}>
      <path d="m15 4 5 5M4 20l5-1L21 7l-5-5L4 14v6Z" />
    </svg>
  );
}
