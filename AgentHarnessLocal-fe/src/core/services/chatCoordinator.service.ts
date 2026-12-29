// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Một lượt chat có stream; không render UI hoặc thực thi công cụ ===
import {continuingWebTask} from '../utils/webProgress.util';
import {CHAT_ATTACHMENT_BYTES} from '../../config/chatApi.config';
import type {ChatApiBridge,ChatPartial,ChatReply} from '../../config/chatApi.config';
import type {ChatSession,ChatModel,ChatMessage} from '../../config/chat.config';
import {chatApiError,chatApiErrorCode,hasModelStepLog} from '../utils/chatApi.util';
// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Dữ liệu của phiên và lượt chat ===
interface Port {get:(id:string)=>ChatSession|undefined;model:(id:string|null)=>ChatModel|undefined;flush:(session:ChatSession)=>Promise<void>;commit:(session:ChatSession)=>Promise<void>;}
interface Status {replacingId?:string;pending:boolean;error:string;errorCode?:string;partial?:ChatPartial;}
interface Job {sshSessionId?:string;startedAt:number;previousId?:string;requestId:string;cancelled:boolean;finished:boolean;settled:Promise<boolean>;partial?:ChatPartial;abort?:Promise<void>;decisions?:Set<string>;}
const IDLE:Status={pending:false,error:''};
// === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Điều phối stream và lưu lượt chat ===
export class ChatCoordinator {
 private jobs=new Map<string,Job>();private states=new Map<string,Status>();private listeners=new Set<()=>void>();
 constructor(private api:Pick<ChatApiBridge,'begin'|'generate'|'cancel'|'release'|'respondApproval'>,private port:Port){}
 subscribe(listener:()=>void){this.listeners.add(listener);return()=>{this.listeners.delete(listener);};}
 getState(id:string){return this.states.get(id)??IDLE;}
 dismissError(id:string, code:string){
  const status=this.getState(id);
  if(!status.pending&&status.errorCode===code)this.publish(id,IDLE);
 }
 owns(id:string){return this.jobs.has(id);}
 canStop(id:string){const job=this.jobs.get(id);return !!job&&!job.cancelled&&!job.finished;}
 private publish(id:string,value:Status){const replacingId=value.pending?this.jobs.get(id)?.previousId:undefined;this.states.set(id,replacingId?{...value,replacingId}:value);for(const listener of this.listeners)listener();}
 // Delta chỉ thuộc lease hiện tại; snapshot cũ/trùng hoặc đến sau kết thúc không được hồi sinh UI.
 acceptDelta(partial:ChatPartial){const job=this.jobs.get(partial.sessionId);if(!job||job.requestId!==partial.requestId||job.cancelled||job.finished||partial.sequence<=(job.partial?.sequence??0))return;job.partial=partial;this.publish(partial.sessionId,{pending:true,error:'',partial});}
 // Chỉ chủ sở hữu lượt đang chạy được trả lời đúng hoạt động đang chờ; khóa đồng bộ chặn nhấn lặp.
 async respondApproval(id:string,requestId:string,activityId:string,allow:boolean){
  const job=this.jobs.get(id),activity=job?.partial?.activities?.find(item=>item.id===activityId);
  if(!job||job.requestId!==requestId||!this.canStop(id)||!activity||activity.status!=='pending'||activity.sessionId!==id||activity.requestId!==requestId||job.decisions?.has(activityId))throw {code:'stale_approval'};
  if(!this.api.respondApproval)throw {code:'approval_unavailable'};
  job.decisions??=new Set();job.decisions.add(activityId);
  try{await this.api.respondApproval(id,requestId,activityId,allow);}catch(error){job.decisions.delete(activityId);throw error;}
 }
 // Lease trước khi dùng bản nháp; mọi lần retry giữ nguyên tin người dùng.
 send(id:string,retry=false,sshSessionId?:string|null):Promise<boolean>{return this.run(id,retry?'retry':'send',sshSessionId);}
 private async run(id:string,mode:'send'|'retry'|'resume',sshSessionId?:string|null):Promise<boolean>{
  const retry=mode!=='send';
  if(this.jobs.has(id))return false;
  if(sshSessionId===null){this.publish(id,{pending:false,error:chatApiError({code:'ssh_unavailable'}),errorCode:'ssh_unavailable'});return false;}
  let session=this.port.get(id);const model=session&&this.port.model(session.modelId);
  if(!session||!model)return false;const last=session.messages.at(-1);if(retry?last?.role!=='user'&&last?.role!=='assistant':!session.draft.trim()&&!session.attachments.length)return false;
  let settle!: (resumable:boolean)=>void;
  const settled=new Promise<boolean>(resolve=>{settle=resolve;});
  const job:Job={sshSessionId,startedAt:performance.now(),previousId:retry&&last?.role==='assistant'&&!last.interrupted?last.id:undefined,requestId:crypto.randomUUID(),cancelled:false,finished:false,settled};
  this.jobs.set(id,job);
  this.publish(id,{pending:true,error:''});
  let leased=false,resumable=true;
  try{
   if(!retry)await validateAttachments(session);await this.port.flush(session);if(job.cancelled)throw {code:'cancelled'};
   const thinking = !!(model.thinking && session.thinking) &&
    (mode !== 'resume' || continuingWebTask(session.messages));
   await this.api.begin({sessionId:id,requestId:job.requestId,modelId:model.id,thinking,...(sshSessionId ? {sshSessionId} : {})});leased=true;if(job.cancelled)throw {code:'cancelled'};
   if(!retry){const latest=this.port.get(id);if(!latest)throw {code:'session'};const message={id:crypto.randomUUID(),role:'user' as const,createdAt:Date.now(),content:session.draft.trim(),codeMode:Boolean(session.codeMode),attachments:session.attachments};session={...latest,modelId:model.id,thinking:!!(model.thinking&&session.thinking),draft:'',attachments:[],messages:[...latest.messages,message]};await this.port.commit(session);}
   if(retry&&(session.modelId!==model.id||session.thinking!==!!(model.thinking&&session.thinking))){const latest=this.port.get(id);if(!latest)throw {code:'session'};await this.port.commit({...latest,modelId:model.id,thinking:!!(model.thinking&&session.thinking)});}
   if(job.cancelled)throw {code:'cancelled'};const reply=await this.api.generate(id,job.requestId,job.previousId,mode==='resume'&&last?.interrupted?last.id:undefined);if(job.cancelled)throw {code:'cancelled'};job.finished=true;
   this.publish(id,{pending:true,error:''});await this.commitReply(id,job,reply,false);this.publish(id,IDLE);return true;
  }catch(error){
   if(leased&&!job.finished){await this.capturePartial(id,job);if(job.partial&&(job.partial.content||job.partial.thinking||job.partial.modelSteps?.some(hasModelStepLog)||job.partial.promptDocuments?.length||job.partial.activities?.length||job.partial.projectAnalysis)&&this.port.get(id)){this.publish(id,{pending:true,error:''});try{await this.commitReply(id,job,job.partial,true);}catch{resumable=false;error={code:'storage'};}}}
   const failure=job.cancelled&&resumable?{code:'cancelled'}:error;
   this.publish(id,{pending:false,error:chatApiError(failure),errorCode:chatApiErrorCode(failure)});return false;
  }finally{
   if(leased)try{await this.api.release(id,job.requestId);}catch{resumable=false;}
   if(this.jobs.get(id)===job)this.jobs.delete(id);settle(resumable);for(const listener of this.listeners)listener();
  }
 }
 // Abort lấy phần cuối đã nhận từ Rust trước khi giải phóng lease/lưu đoạn dở dang.
 private capturePartial(id:string,job:Job){if(!job.abort)job.abort=this.api.cancel(id,job.requestId).then(partial=>{if(partial&&partial.requestId===job.requestId&&partial.sessionId===id&&partial.sequence>=(job.partial?.sequence??0))job.partial=partial;}).catch(()=>{});return job.abort;}
 // Lưu tài liệu và hoạt động theo đúng lượt nhận, kể cả khi người dùng dừng.
 private async commitReply(id: string, job: Job, reply: ChatReply, interrupted: boolean) {
  const hasLog = reply.activities?.length || reply.modelSteps?.some(hasModelStepLog) || reply.promptDocuments?.length || reply.projectAnalysis;
  if (job.previousId && interrupted && !hasLog) return;
  const latest = this.port.get(id);
  if (!latest) throw {code:'session'};
  const last = latest.messages.at(-1);
  if (job.previousId && last?.id !== job.previousId) throw {code:'session'};
  const emptyAttempt = last?.interrupted && !last.content.trim() && !last.modelSteps?.some(hasModelStepLog) && !last.projectAnalysis && !last.promptDocuments?.length;
  const replace = last && !last.activities?.length && ((job.previousId && !interrupted) || emptyAttempt);
  const messages = replace ? latest.messages.slice(0, -1) : latest.messages;
  const message: ChatMessage = {
   id: crypto.randomUUID(), role: 'assistant', createdAt: Date.now(), content: reply.content,
   modelId: reply.modelId, modelName: reply.modelName, modelSteps: reply.modelSteps,
   thinking: reply.modelSteps?.length ? undefined : reply.thinking,
   thinkingMs: reply.modelSteps?.length ? undefined : reply.thinkingMs, promptDocuments: reply.promptDocuments, activities: reply.activities,
   projectAnalysis: reply.projectAnalysis, interrupted, requestId: job.requestId,
   activityMs: Math.round(performance.now() - job.startedAt),
   streamSequence: job.partial?.sequence,
  };
  await this.port.commit({...latest, messages: [...messages, message]});
 }
 // Chỉ mở request mới sau khi đã lưu kết quả và giải phóng request cũ.
 async resume(id:string,sshSessionId?:string|null):Promise<boolean>{
  const job=this.jobs.get(id);
  if(job){
   if(job.cancelled||job.finished||job.partial?.activities?.some(item=>item.status==='pending'||item.status==='running'))return false;
   await this.cancel(id);
   if(!await job.settled)return false;
  }
  const last=this.port.get(id)?.messages.at(-1);
  if(last?.role!=='user'&&!last?.interrupted)return false;
  return this.run(id,'resume',job ? job.sshSessionId : sshSessionId);
 }
 async cancel(id:string){const job=this.jobs.get(id);if(!job||job.finished||job.cancelled)return;job.cancelled=true;for(const listener of this.listeners)listener();await this.capturePartial(id,job);}
 stopAll(){for(const id of this.jobs.keys())void this.cancel(id);}
}
async function validateAttachments(session:ChatSession){let total=0;for(const attachment of session.attachments)for(const file of attachment.files){total+=file.size;if(total>CHAT_ATTACHMENT_BYTES)throw {code:'context_limit'};const bytes=new Uint8Array(await file.arrayBuffer());try{if(bytes.includes(0))throw Error();new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{throw {code:'attachments'};}}}
