// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Cấu hình indent tĩnh ===
import { CODE_INDENT } from '../../config/file-preview.config';

// === [TẦNG 9 - HÀM TIỆN ÍCH THUẦN TÚY]: Indent không xóa nội dung đang được chọn ===
export function indentCode(value: string, start: number, end: number, outdent: boolean) {
  if (start === end && !outdent) return { value: value.slice(0, start) + CODE_INDENT + value.slice(end), start: start + CODE_INDENT.length, end: start + CODE_INDENT.length };
  const first = value.lastIndexOf('\n', start - 1) + 1;
  const last = Math.max(start, end - (end > start && value[end - 1] === '\n' ? 1 : 0));
  const nextLine = value.indexOf('\n', last);
  const stop = nextLine < 0 ? value.length : nextLine;
  const block = value.slice(first, stop);
  const lines = block.split('\n');
  const changed = lines.map((line) => !outdent ? CODE_INDENT + line : line.startsWith('\t') ? line.slice(1) : line.slice(Math.min(CODE_INDENT.length, line.match(/^ */)?.[0].length ?? 0))).join('\n');
  const removed = block.length - changed.length;
  return { value: value.slice(0, first) + changed + value.slice(stop), start: start === end ? Math.max(first, start - removed) : first, end: start === end ? Math.max(first, start - removed) : first + changed.length };
}
