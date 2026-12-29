// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Thuộc tính SVG nhận từ thành phần Icon dùng chung ===
import type { SVGProps } from 'react';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Icon thuần hiển thị, không chứa state hoặc nghiệp vụ ===
type MoreIconProps = SVGProps<SVGSVGElement>;

export function MoreIcon(props: MoreIconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" {...props}>
      <g fill="currentColor" stroke="none">
        <circle cx="5" cy="12" r="1.65" />
        <circle cx="12" cy="12" r="1.65" />
        <circle cx="19" cy="12" r="1.65" />
      </g>
    </svg>
  );
}
