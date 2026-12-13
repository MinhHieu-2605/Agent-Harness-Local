// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Hợp đồng kết quả chạy độc lập với panel Terminal ===
import type {TerminalChunk,TerminalSession} from './terminal.config';
export interface CodeRunHandle {meta:TerminalSession;status:()=>Promise<TerminalSession>;write:(id:string,data:Uint8Array)=>Promise<void>;read:(id:string,cursor:number,interactive?:boolean)=>Promise<TerminalChunk>;resize:(id:string,cols:number,rows:number)=>Promise<void>;stop:()=>Promise<void>;close:()=>Promise<void>;}

export const CODE_RUN_OUTPUT_BYTES=1024*1024;
export const CODE_RUN_READ_BYTES=64*1024;

export interface CodeRunResult {id:string;output:string;exitCode:number|null;stopped:boolean;truncated:boolean;incomplete:boolean;folderId:string|null;createdAt:number;}
export interface StoredCodeRun extends CodeRunResult {code:string;language:string;}
export type CodeRunComplete=(result:CodeRunResult)=>void|Promise<void>;
export const CODE_RUN_HISTORY_LIMIT=8;
