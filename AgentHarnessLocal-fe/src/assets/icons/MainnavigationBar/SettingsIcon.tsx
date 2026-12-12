// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Kiểu thuộc tính SVG của React ===
import type { SVGProps } from 'react';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Thuộc tính hiển thị nhận từ Icon dùng chung ===
type SettingsIconProps = SVGProps<SVGSVGElement>;

export function SettingsIcon(props: SettingsIconProps) {
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Hình học icon; màu, nét và fill do CSS chung điều khiển ===
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" {...props}>
      <path fill="none" d="M3 5.5h3.5m5 0H21M3 12h10m5 0h3M3 18.5h3.5m5 0H21" /><rect x="6.5" y="3" width="5" height="5" rx="1.5" /><rect x="13" y="9.5" width="5" height="5" rx="1.5" /><rect x="6.5" y="16" width="5" height="5" rx="1.5" />
    </svg>
  );
}
