// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Kiểu SVG của React ===
import type { SVGProps } from 'react';

export function CodeFileIcon(props: SVGProps<SVGSVGElement>) {
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Tệp mã nguồn với góc gấp và dấu ngoặc ===
  return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" {...props}><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Zm0 0v5h5M10 12l-2 2 2 2m4-4 2 2-2 2" /></svg>;
}
