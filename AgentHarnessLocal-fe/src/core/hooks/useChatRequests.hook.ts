// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: UI theo dõi lượt chat của từng phiên và các cửa sổ khác ===
import {useEffect,useReducer,useRef,useState} from 'react';
import {beginChat,cancelChat,generateChat,releaseChat,respondChatApproval} from '../../api/chat.api';
import type {ChatSession,ChatModel} from '../../config/chat.config';
import type {ChatJob,ChatPartial} from '../../config/chatApi.config';
import {ChatCoordinator} from '../services/chatCoordinator.service';
interface Port {get:(id:string)=>ChatSession|undefined;model:(id:string|null)=>ChatModel|undefined;flush:(session:ChatSession)=>Promise<void>;commit:(session:ChatSession)=>Promise<void>;}
export function useChatRequests(port:Port){
 // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Callback luôn đọc snapshot mới nhất, không bắt nhầm phiên khi đổi màn ===
 const latest=useRef(port);latest.current=port;const mounted=useRef(true),[,render]=useReducer(n=>n+1,0),[remote,setRemote]=useState<ChatJob[]>([]),[streams,setStreams]=useState<Record<string,ChatPartial>>({});const remoteRef=useRef(remote);remoteRef.current=remote;
 const controller=useRef<ChatCoordinator|null>(null);if(!controller.current)controller.current=new ChatCoordinator({begin:beginChat,generate:generateChat,cancel:cancelChat,release:releaseChat,respondApproval:respondChatApproval},{get:id=>mounted.current?latest.current.get(id):undefined,model:id=>latest.current.model(id),flush:session=>latest.current.flush(session),commit:session=>latest.current.commit(session)});
 const chat=controller.current;
 // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Không polling; snapshot ban đầu không ghi đè event mới hơn ===
 useEffect(()=>{mounted.current=true;const stop=chat.subscribe(render);let active=true,version=0;const bridge=window.desktop?.chat;
  function refresh(){const request=++version;void bridge?.state().then(jobs=>{if(active&&request===version){remoteRef.current=jobs;setRemote(jobs);setStreams(current=>Object.fromEntries(Object.entries(current).filter(([id,partial])=>jobs.some(job=>job.sessionId===id&&job.requestId===partial.requestId))));}}).catch(()=>{});}
  const unsubscribe=bridge?.onChanged(refresh);const stopStream=bridge?.onDelta(partial=>{if(!active)return;chat.acceptDelta(partial);if(remoteRef.current.some(job=>job.sessionId===partial.sessionId&&job.requestId===partial.requestId))setStreams(current=>(current[partial.sessionId]?.sequence??0)>=partial.sequence?current:{...current,[partial.sessionId]:partial});});const leave=()=>chat.stopAll();window.addEventListener('pagehide',leave);refresh();return()=>{window.removeEventListener('pagehide',leave);active=false;mounted.current=false;stop();unsubscribe?.();stopStream?.();chat.stopAll();};},[chat]);
 // === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Một model request cho mỗi Send/Retry; không có vòng lặp ===
 return {dismissError:(id:string,code:string)=>chat.dismissError(id,code),respondApproval:(id:string,requestId:string,activityId:string,allow:boolean)=>chat.respondApproval(id,requestId,activityId,allow),send:(id:string,sshSessionId?:string|null)=>chat.send(id,false,sshSessionId),retry:(id:string,sshSessionId?:string|null)=>chat.send(id,true,sshSessionId),resume:(id:string,sshSessionId?:string|null)=>chat.resume(id,sshSessionId),cancel:(id:string)=>chat.cancel(id),state:(id:string|null)=>{const own=id?chat.getState(id):{pending:false,error:''};const partial=own.partial??(id&&!own.error&&!chat.owns(id)&&remote.some(job=>job.sessionId===id)?streams[id]:undefined);return {...own,partial:partial||undefined,pending:own.pending||remote.some(job=>job.sessionId===id),canStop:!!id&&chat.canStop(id)};}};
}
