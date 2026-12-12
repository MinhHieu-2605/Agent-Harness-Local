// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Thuộc tính SVG dùng chung ===
import type { SVGProps } from 'react';

export function MaximizeWindowIcon(props: SVGProps<SVGSVGElement>) {
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Hình học icon cửa sổ, màu theo CSS ===
  return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" {...props}><rect x="5" y="5" width="14" height="14" rx="2" /></svg>;
}
