// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Icon tệp từ React Icons, không chứa state hoặc nghiệp vụ ===
import type { SVGProps } from 'react';
import { VscOutput } from 'react-icons/vsc';

export function LogFileIcon(props: SVGProps<SVGSVGElement>) {
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Hình học thư viện; màu/kích thước theo CSS chung ===
  return <VscOutput {...props} aria-hidden="true" focusable="false" />;
}
