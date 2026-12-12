// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Kích thước giao diện được cấu hình tập trung ===
import { BROWSER_MIN_SCALE, BROWSER_SEARCH_URL } from '../../config/browser.config';
import type { BrowserSize } from '../../config/browser.config';
// === [TẦNG 9 - HÀM TIỆN ÍCH THUẦN TÚY]: Chuẩn hóa URL, không cấp quyền file hoặc giao thức nội bộ ===
export function normalizeBrowserUrl(value: string) {
  const text=value.trim();
  const local=/^(localhost|127\.\d+\.\d+\.\d+|\[::1\])(?::\d+)?(?:[/?#]|$)/i.test(text);
  const domainPort=/^[^\s/:]+\.([^\s/:]+):\d+(?:[/?#]|$)/i.test(text);
  const input=/^[a-z][a-z\d+.-]*:/i.test(text) && !local && !domainPort ? text : `${local?'http':'https'}://${text}`;
  let url: URL;
  try { url=new URL(input); } catch { throw new Error('Enter a valid website URL.'); }
  if(!['http:','https:'].includes(url.protocol)||!url.hostname||url.username||url.password||['tauri.localhost','ipc.localhost'].includes(url.hostname))throw new Error('Only HTTP and HTTPS websites can be opened.');
  return url.href;
}
export function resolveBrowserAddress(value: string) {
  const text=value.trim();
  if(!text)throw new Error('Enter a valid website URL.');
  const isAddress=/^[a-z][a-z\d+.-]*:/i.test(text)||(!/\s/.test(text)&&(/^(?:localhost|\[::1\])(?:[:/?#]|$)/i.test(text)||/^[^\s/]+\.[^\s/]+/.test(text)));
  return isAddress?normalizeBrowserUrl(text):`${BROWSER_SEARCH_URL}${encodeURIComponent(text)}`;
}

// Kích thước logic giữ nguyên; chỉ co đều bản xem trước trên canvas.
export function browserViewportScale(requested:BrowserSize,available:BrowserSize,fill=1) {
  return Math.max(BROWSER_MIN_SCALE,Math.min(1,available.width*fill/requested.width,available.height*fill/requested.height));
}
