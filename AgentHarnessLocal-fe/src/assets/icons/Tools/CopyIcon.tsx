// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Thuộc tính SVG dùng chung ===
import type { SVGProps } from 'react';

export function CopyIcon(props: SVGProps<SVGSVGElement>) {
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Hình học icon; màu và kích thước lấy từ CSS ===
  return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" {...props}><rect x="8" y="8" width="13" height="13" rx="3" /><path d="M15 8V6a3 3 0 0 0-3-3H6a3 3 0 0 0-3 3v6a3 3 0 0 0 3 3h2" /></svg>;
}
