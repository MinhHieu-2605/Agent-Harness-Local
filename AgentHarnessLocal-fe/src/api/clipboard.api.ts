// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Clipboard native chỉ qua command được giới hạn cho UI tin cậy ===
import {invoke,isTauri} from '@tauri-apps/api/core';
export async function writeClipboard(text:string){
 if(isTauri())return invoke<void>('clipboard_write',{text});
 if(!navigator.clipboard?.writeText)throw Error('Clipboard writing is unavailable.');
 return navigator.clipboard.writeText(text);
}
