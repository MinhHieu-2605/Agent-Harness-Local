// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Kiểu SVG dùng chung ===
import type { SVGProps } from 'react';
export function LanguageIcon(props: SVGProps<SVGSVGElement>) {
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Quả địa cầu biểu thị ngôn ngữ ===
  return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" {...props}><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c-5 5-5 13 0 18 5-5 5-13 0-18Z" /></svg>;
}
