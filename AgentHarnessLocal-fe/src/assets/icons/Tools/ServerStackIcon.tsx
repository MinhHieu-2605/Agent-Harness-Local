// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Biểu tượng máy chủ dùng nét hệ thống ===
import type { SVGProps } from 'react';

export function ServerStackIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" {...props}>
      <rect x="3" y="4" width="18" height="6" rx="1.5" />
      <rect x="3" y="14" width="18" height="6" rx="1.5" />
      <path d="M7 7h.01M7 17h.01M12 7h5M12 17h5" />
    </svg>
  );
}
