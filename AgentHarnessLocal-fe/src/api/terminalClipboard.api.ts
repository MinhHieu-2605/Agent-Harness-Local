// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Clipboard Linux đi qua IPC cố định thay vì Async Clipboard của WebKit ===
import { invoke } from '@tauri-apps/api/core';
// === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Chỉ đọc/ghi văn bản khi người dùng yêu cầu copy hoặc paste ===
// Đọc clipboard hệ thống; bản web dùng quyền clipboard của trình duyệt.
export async function readTerminalClipboard(native:boolean,ssh=false):Promise<string> {
  if(native)return invoke<string>('terminal_clipboard_read',{ssh});
  if(!navigator.clipboard?.readText)throw Error('Clipboard reading is unavailable.');
  return navigator.clipboard.readText();
}
// Ghi văn bản được chọn bằng clipboard hệ thống trong ứng dụng Linux.
export async function writeTerminalClipboard(text:string,native:boolean,ssh=false):Promise<void> {
  if(native)return invoke<void>('terminal_clipboard_write',{text,ssh});
  if(!navigator.clipboard?.writeText)throw Error('Clipboard writing is unavailable.');
  return navigator.clipboard.writeText(text);
}
