// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Giữ đầu ra hữu hạn sau khi hoàn tất, giải phóng PTY/slot native ===
import {codeRunApi} from '../../api/runCode.api';
import {CODE_RUN_OUTPUT_BYTES,CODE_RUN_READ_BYTES} from '../../config/codeRun.config';
import type {CodeRunHandle,CodeRunComplete,StoredCodeRun} from '../../config/codeRun.config';
import {TERMINAL_EXIT_DRAIN_READS,TERMINAL_OUTPUT_POLL_MS} from '../../config/terminal.config';
import type {TerminalSession,TerminalChunk} from '../../config/terminal.config';
import {decodeTerminalBytes,encodeTerminalBytes} from '../utils/terminal.util';
import {codeRunTranscript} from '../utils/codeRunTranscript.util';
type Port=Omit<typeof codeRunApi,'start'>;
export function createCodeRunHandle(meta:TerminalSession,port:Port,onComplete?:CodeRunComplete):CodeRunHandle{
 let started=false,stopped=false,truncated=false,notified=false;
 const createdAt=Date.now();
 let info=meta,bytes=new Uint8Array(0),start=0,tail=0,empty=0,complete=false,released=false,queue=Promise.resolve();
 function serial<T>(job:()=>Promise<T>){const next=queue.then(job);queue=next.then(()=>{},()=>{});return next;}
 async function release(){if(!released){await port.close(meta.id);released=true;}}
 async function finish(incomplete=false){
  complete=true;
  try{if(started&&onComplete&&!notified){notified=true;await onComplete({id:meta.id,folderId:meta.projectId,createdAt,output:codeRunTranscript(bytes),exitCode:info.exitCode,stopped,truncated,incomplete});}}
  finally{await release();}
 }
 function remember(chunk:TerminalChunk){
  const data=decodeTerminalBytes(chunk.data);if(chunk.start>tail||chunk.truncated){truncated=true;bytes=new Uint8Array(0);start=chunk.start;tail=chunk.start;}
  const offset=Math.max(0,tail-chunk.start);if(data.length>offset){const added=data.subarray(offset),joined=new Uint8Array(bytes.length+added.length);joined.set(bytes);joined.set(added,bytes.length);bytes=joined;tail=chunk.end;if(bytes.length>CODE_RUN_OUTPUT_BYTES){truncated=true;const trim=bytes.length-CODE_RUN_OUTPUT_BYTES;bytes=bytes.slice(trim);start+=trim;}}
  if(chunk.exitCode!==null)info={...info,exitCode:chunk.exitCode,busy:false};
 }
 function replay(cursor:number):TerminalChunk{const begin=Math.max(start,Math.min(cursor,tail)),end=Math.min(tail,begin+CODE_RUN_READ_BYTES);return {start:begin,end,tail,data:encodeTerminalBytes(bytes.subarray(begin-start,end-start)),truncated:cursor<start,exitCode:info.exitCode,replayEnd:tail};}
 async function read(cursor:number){
  if(complete)return replay(cursor);
  const chunk=await port.read(meta.id,cursor);remember(chunk);
  empty=chunk.exitCode!==null&&!chunk.data&&chunk.end>=chunk.tail?empty+1:0;
  if(empty>=TERMINAL_EXIT_DRAIN_READS){if(onComplete)await finish();else{complete=true;await release().catch(()=>{});}}
  return chunk;
 }
 async function drain(){
  while(!complete){const chunk=await read(tail);if(!complete&&chunk.end>=chunk.tail)await new Promise(resolve=>setTimeout(resolve,TERMINAL_OUTPUT_POLL_MS));}
 }
 async function status(){
  if(complete)return info;
  info=await port.status(meta.id);
  if(info.exitCode!==null)await drain();
  return info;
 }
 return {meta,read:(_id,cursor)=>serial(()=>read(cursor)),status:()=>serial(status),resize:(_id,cols,rows)=>serial(async()=>{if(!complete&&info.exitCode===null){await port.resize(meta.id,cols,rows);started=true;}}),write:(_id,data)=>serial(async()=>{if(!complete&&info.exitCode===null)await port.write(meta.id,data);}),stop:()=>serial(async()=>{if(!complete){await port.stop(meta.id);stopped=true;info=await port.status(meta.id);if(onComplete)await status();}}),close:()=>serial(async()=>{
  if(!onComplete||complete||!started){await release();return;}
  try{
   if(info.exitCode===null)info=await port.status(meta.id);
   if(info.exitCode===null){await port.stop(meta.id);stopped=true;await status();}
   else await drain();
  }
  catch(error){if(!complete)await finish(true);throw error;}
  if(!complete)await finish(true);
 })};
}
export async function runChatCode(sessionId:string,code:string,language:string,onComplete?:(result:StoredCodeRun)=>void|Promise<void>){return createCodeRunHandle(await codeRunApi.start(sessionId,code,language),codeRunApi,onComplete?result=>onComplete({...result,code,language}):undefined);}
