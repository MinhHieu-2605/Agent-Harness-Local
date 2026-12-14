// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Biểu tượng bố cục trang dùng nét hệ thống ===
import type { SVGProps } from 'react';

export function WebLayoutIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" {...props}>
      <rect x="3" y="4.5" width="18" height="15" rx="2" />
      <path d="M3 9h18M9 9v10.5M12.5 12.5h5M12.5 16h3" />
    </svg>
  );
}
