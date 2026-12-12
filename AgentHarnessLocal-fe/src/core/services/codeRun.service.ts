// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Giữ đầu ra hữu hạn sau khi hoàn tất, giải phóng PTY/slot native ===
import {codeRunApi} from '../../api/runCode.api';
import {CODE_RUN_OUTPUT_BYTES,CODE_RUN_READ_BYTES} from '../../config/codeRun.config';
import type {CodeRunHandle} from '../../config/codeRun.config';
import {TERMINAL_EXIT_DRAIN_READS,TERMINAL_OUTPUT_POLL_MS} from '../../config/terminal.config';
import type {TerminalSession,TerminalChunk} from '../../config/terminal.config';
import {decodeTerminalBytes,encodeTerminalBytes} from '../utils/terminal.util';
type Port=Omit<typeof codeRunApi,'start'>;
export function createCodeRunHandle(meta:TerminalSession,port:Port):CodeRunHandle{
 let info=meta,bytes=new Uint8Array(0),start=0,tail=0,empty=0,complete=false,released=false,queue=Promise.resolve();
 function serial<T>(job:()=>Promise<T>){const next=queue.then(job);queue=next.then(()=>{},()=>{});return next;}
 async function release(){if(!released){await port.close(meta.id);released=true;}}
 function remember(chunk:TerminalChunk){
  const data=decodeTerminalBytes(chunk.data);if(chunk.start>tail||chunk.truncated){bytes=new Uint8Array(0);start=chunk.start;tail=chunk.start;}
  const offset=Math.max(0,tail-chunk.start);if(data.length>offset){const added=data.subarray(offset),joined=new Uint8Array(bytes.length+added.length);joined.set(bytes);joined.set(added,bytes.length);bytes=joined;tail=chunk.end;if(bytes.length>CODE_RUN_OUTPUT_BYTES){const trim=bytes.length-CODE_RUN_OUTPUT_BYTES;bytes=bytes.slice(trim);start+=trim;}}
  if(chunk.exitCode!==null)info={...info,exitCode:chunk.exitCode,busy:false};
 }
 function replay(cursor:number):TerminalChunk{const begin=Math.max(start,Math.min(cursor,tail)),end=Math.min(tail,begin+CODE_RUN_READ_BYTES);return {start:begin,end,tail,data:encodeTerminalBytes(bytes.subarray(begin-start,end-start)),truncated:cursor<start,exitCode:info.exitCode,replayEnd:tail};}
 async function read(cursor:number){
  if(complete)return replay(cursor);
  const chunk=await port.read(meta.id,cursor);remember(chunk);
  empty=chunk.exitCode!==null&&!chunk.data&&chunk.end>=chunk.tail?empty+1:0;
  if(empty>=TERMINAL_EXIT_DRAIN_READS){complete=true;await release().catch(()=>{});}
  return chunk;
 }
 async function status(){
  if(complete)return info;
  info=await port.status(meta.id);
  if(info.exitCode!==null){while(!complete){const chunk=await read(tail);if(!complete&&chunk.end>=chunk.tail)await new Promise(resolve=>setTimeout(resolve,TERMINAL_OUTPUT_POLL_MS));}}
  return info;
 }
 return {meta,read:(_id,cursor)=>serial(()=>read(cursor)),status:()=>serial(status),resize:(_id,cols,rows)=>serial(async()=>{if(!complete&&info.exitCode===null)await port.resize(meta.id,cols,rows);}),write:(_id,data)=>serial(async()=>{if(!complete&&info.exitCode===null)await port.write(meta.id,data);}),stop:()=>serial(async()=>{if(!complete){await port.stop(meta.id);info=await port.status(meta.id);}}),close:()=>serial(release)};
}
export async function runChatCode(sessionId:string,code:string,language:string){return createCodeRunHandle(await codeRunApi.start(sessionId,code,language),codeRunApi);}
