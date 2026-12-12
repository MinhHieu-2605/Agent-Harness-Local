// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Icon tệp từ React Icons, không chứa state hoặc nghiệp vụ ===
import type { SVGProps } from 'react';
import { SiMarkdown } from 'react-icons/si';

export function MarkdownFileIcon(props: SVGProps<SVGSVGElement>) {
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Hình học thư viện; màu/kích thước theo CSS chung ===
  return <SiMarkdown {...props} aria-hidden="true" focusable="false" />;
}
