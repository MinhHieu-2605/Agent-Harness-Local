// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Thuộc tính SVG dùng chung ===
import type { SVGProps } from 'react';

export function BranchIcon(props: SVGProps<SVGSVGElement>) {
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Hình học icon; màu và kích thước lấy từ CSS ===
  return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" {...props}><path d="M6 4v10a4 4 0 0 0 4 4h8M6 10h8a4 4 0 0 0 4-4V4M15 7l3-3 3 3" /><circle cx="6" cy="4" r="2" /><circle cx="18" cy="18" r="2" /></svg>;
}
