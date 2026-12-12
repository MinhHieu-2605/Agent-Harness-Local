// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Icon tệp từ React Icons, không chứa state hoặc nghiệp vụ ===
import type { SVGProps } from 'react';
import { SiGnubash } from 'react-icons/si';

export function ShellFileIcon(props: SVGProps<SVGSVGElement>) {
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Hình học thư viện; màu/kích thước theo CSS chung ===
  return <SiGnubash {...props} aria-hidden="true" focusable="false" />;
}
