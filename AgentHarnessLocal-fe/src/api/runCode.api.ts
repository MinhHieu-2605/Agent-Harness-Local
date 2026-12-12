// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: IO tiến trình chỉ qua command cố định và thao tác người dùng ===
import {invoke,isTauri} from '@tauri-apps/api/core';
import type {TerminalSession,TerminalChunk} from '../config/terminal.config';
export const codeRunApi={
 async start(sessionId:string,code:string,language:string){if(!isTauri())throw Error('Open the Linux app to run code.');return invoke<TerminalSession>('code_run_start',{request:{sessionId,code,language}});},
 read:(id:string,cursor:number)=>invoke<TerminalChunk>('code_run_read',{id,cursor}),
 status:(id:string)=>invoke<TerminalSession>('code_run_status',{id}),
 resize:(id:string,cols:number,rows:number)=>invoke<void>('code_run_resize',{id,cols,rows}),
 write:(id:string,data:Uint8Array)=>invoke<void>('code_run_write',{id,data:Array.from(data)}),
 stop:(id:string)=>invoke<void>('code_run_stop',{id}),
 close:(id:string)=>invoke<void>('code_run_close',{id}),
};
