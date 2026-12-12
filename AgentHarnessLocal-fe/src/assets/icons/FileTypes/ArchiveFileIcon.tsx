// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Icon tệp từ React Icons, không chứa state hoặc nghiệp vụ ===
import type { SVGProps } from 'react';
import { VscFileZip } from 'react-icons/vsc';

export function ArchiveFileIcon(props: SVGProps<SVGSVGElement>) {
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Hình học thư viện; màu/kích thước theo CSS chung ===
  return <VscFileZip {...props} aria-hidden="true" focusable="false" />;
}
