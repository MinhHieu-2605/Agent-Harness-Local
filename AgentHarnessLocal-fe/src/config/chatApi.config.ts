// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Chat văn bản thật, chưa có vòng lặp agent hoặc tool calling ===
export interface ChatBegin {sessionId:string;requestId:string;modelId:string;thinking:boolean;}
export interface ChatJob {sessionId:string;requestId:string;owner:string;}
export interface ChatReply {content:string;thinking?:string;thinkingMs?:number;modelId:string;modelName:string;}
export interface ChatPartial extends ChatReply {sessionId:string;requestId:string;sequence:number;thinking:string;parentMessageId?:string;}
export interface ChatApiBridge {begin:(request:ChatBegin)=>Promise<void>;generate:(sessionId:string,requestId:string,regenerateMessageId?:string)=>Promise<ChatReply>;cancel:(sessionId:string,requestId:string)=>Promise<ChatPartial|null|undefined>;release:(sessionId:string,requestId:string)=>Promise<void>;onDelta:(callback:(partial:ChatPartial)=>void)=>()=>void;state:()=>Promise<ChatJob[]>;onChanged:(callback:(jobs:ChatJob[])=>void)=>()=>void;}
export const CHAT_ATTACHMENT_BYTES=512*1024;
export const CHAT_API_ERRORS:Readonly<Record<string,string>>={
 stream_error:'The response stream failed. The received text has been kept.',stream_incomplete:'The response stream ended unexpectedly. The received text has been kept.',
 native_only:'Open the desktop app to chat with a model.',busy:'This chat is already waiting for a model response.',cancelled:'Response stopped. You can retry the last message.',
 configuration:'Configure a valid model and API connection in Settings → Models.',session:'Could not load this chat. Reopen it and try again.',
 unsupported_format:'Unsupported API format. Use openai, openai-compatible, ollama or anthropic.',
 invalid_response:'The model returned no text response.',invalid_history:'This conversation cannot be sent. Start a new chat or check the last message.',
 attachments:'This file is not supported for API chat. Use UTF-8 text or code files.',context_limit:'This conversation is too large. Start a new chat or remove attachments.',
 authentication:'Authentication failed. Check the API key or token.',not_found:'The API endpoint or model was not found. Check Settings → Models.',
 rate_limit:'The server rejected the request due to a rate or quota limit.',timeout:'Could not connect to the model server in time. Check the network or API settings.',
 network:'Could not reach the model server. Check the network and API settings.',redirect:'The server redirected the request. Enter the final API base URL.',
 response_too_large:'The model response exceeds the size limit.',http:'The server rejected this chat request. Check the model and API settings.',
 permission:'This window cannot send model requests.',storage:'Could not save the chat. Your message has been kept.',
 thinking:'This model does not support the selected Thinking setting. Change Thinking mode and retry.',
 capacity:'Too many chats are waiting for a model. Wait or stop another response.'
};
export const CHAT_API_FALLBACK_ERROR='Could not get a model response. Your message has been kept.';
