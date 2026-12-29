// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Chỉ IPC cố định; API key được Rust đọc từ cấu hình đã lưu ===
import type {ChatBegin} from '../config/chatApi.config';
// === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Không có request mạng khi import hoặc render ===
function bridge(){if(!window.desktop?.chat)throw {code:'native_only'};return window.desktop.chat;}
export async function beginChat(request:ChatBegin){return bridge().begin(request);}
export async function generateChat(sessionId:string,requestId:string,regenerateMessageId?:string,resumeMessageId?:string){return bridge().generate(sessionId,requestId,regenerateMessageId,resumeMessageId);}
export async function cancelChat(sessionId:string,requestId:string){return bridge().cancel(sessionId,requestId);}

export async function releaseChat(sessionId:string,requestId:string){return bridge().release(sessionId,requestId);}

// Chỉ gửi định danh của vé duyệt; payload thực thi luôn nằm trong Rust.
export async function respondChatApproval(sessionId:string,requestId:string,activityId:string,allow:boolean){const api=bridge();if(!api.respondApproval)throw {code:'approval_unavailable'};return api.respondApproval(sessionId,requestId,activityId,allow);}

export async function recoverableChatDeletions(sessionId:string){
  return window.desktop?.chat?.recoverableDeletions?.(sessionId) ?? [];
}

export async function undoChatDeletion(sessionId:string,activityId:string){
  const undo = window.desktop?.chat?.undoDeletion;
  if (!undo) throw {code:'undo_unavailable'};
  await undo(sessionId,activityId);
}

export async function readPermissionPolicy() {
  const read = bridge().permissionPolicy;
  if (!read) throw new Error('Could not load the approval policy.');
  return read();
}
