// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Thuộc tính SVG dùng chung ===
import type { SVGProps } from 'react';

export function PanelRightIcon(props: SVGProps<SVGSVGElement>) {
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Viền bo góc và vách panel bên phải ===
  return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" {...props}><rect x="3" y="4" width="18" height="16" rx="3" /><path d="M15 4v16" /></svg>;
}
