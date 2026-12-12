// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Chỉ IPC cố định; API key được Rust đọc từ cấu hình đã lưu ===
import type {ChatBegin} from '../config/chatApi.config';
// === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Không có request mạng khi import hoặc render ===
function bridge(){if(!window.desktop?.chat)throw {code:'native_only'};return window.desktop.chat;}
export async function beginChat(request:ChatBegin){return bridge().begin(request);}
export async function generateChat(sessionId:string,requestId:string,regenerateMessageId?:string){return bridge().generate(sessionId,requestId,regenerateMessageId);}
export async function cancelChat(sessionId:string,requestId:string){return bridge().cancel(sessionId,requestId);}

export async function releaseChat(sessionId:string,requestId:string){return bridge().release(sessionId,requestId);}
