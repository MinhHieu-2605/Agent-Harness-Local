// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Lưu phiên hiện tại trước khi Rust đọc folderId để thực thi ===
import {runChatCode} from './codeRun.service';
import {CODE_RUN_HISTORY_LIMIT} from '../../config/codeRun.config';
import type {ChatSession} from '../../config/chat.config';
interface Port {get:(id:string)=>ChatSession|undefined;flush:(session:ChatSession)=>Promise<void>;run?:typeof runChatCode;commit?:(session:ChatSession)=>Promise<void>;}
export async function runStoredChatCode(id:string,code:string,language:string,port:Port){
 const session=port.get(id);if(!session||session.id!==id)throw Error('This chat has been deleted.');
 await port.flush(session).catch(()=>{throw Error('Save the chat before running code.');});
 return (port.run??runChatCode)(id,code,language,port.commit?async result=>{
  const latest=port.get(id);if(!latest||latest.id!==id)return;
  const codeRuns=[...(latest.codeRuns??[]).filter(run=>run.id!==result.id),result].slice(-CODE_RUN_HISTORY_LIMIT);
  await port.commit!({...latest,codeRuns}).catch(()=>{throw Error('Could not save the code run result.');});
 }:undefined);
}
