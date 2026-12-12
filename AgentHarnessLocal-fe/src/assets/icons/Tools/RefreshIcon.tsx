// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Thuộc tính SVG dùng chung ===
import type { SVGProps } from 'react';

export function RefreshIcon(props: SVGProps<SVGSVGElement>) {
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Hình học icon công cụ, màu và nét theo CSS ===
  return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" {...props}><path d="M20 7a8 8 0 1 0 1 6M20 3v5h-5" /></svg>;
}
