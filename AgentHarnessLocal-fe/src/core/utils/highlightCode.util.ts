// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Parser tạo cây token, không tạo HTML hoặc chạy script ===
import { common, createLowlight } from 'lowlight';
import powershell from 'highlight.js/lib/languages/powershell';
import dockerfile from 'highlight.js/lib/languages/dockerfile';
import type { RootContent } from 'hast';
import { MAX_HIGHLIGHT_CHARACTERS } from '../../config/file-preview.config';
import type { CodeToken } from '../../config/folder.config';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Chỉ nạp grammar phổ biến, file lớn dùng văn bản thuần ===
const HIGHLIGHTER = createLowlight({ ...common, powershell, dockerfile });

// === [TẦNG 9 - HÀM TIỆN ÍCH THUẦN TÚY]: Chỉ chấp nhận text/span token từ parser ===
function convertToken(node: RootContent): CodeToken {
  if (node.type === 'text') return { type: 'text', value: node.value };
  if (node.type === 'element') return { type: 'element', className: Array.isArray(node.properties.className) ? node.properties.className.join(' ') : '', children: node.children.map(convertToken) };
  return { type: 'text', value: '' };
}
export function highlightCode(content: string, language: string): CodeToken[] {
  if (content.length > MAX_HIGHLIGHT_CHARACTERS || !HIGHLIGHTER.registered(language)) return [{ type: 'text', value: content }];
  try { return HIGHLIGHTER.highlight(language, content).children.map(convertToken); }
  catch { return [{ type: 'text', value: content }]; }
}
