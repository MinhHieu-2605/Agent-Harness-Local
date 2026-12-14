import type {CodeRunHandle} from '../../config/codeRun.config';
// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Tin nhắn chỉ hiển thị dữ liệu và gọi callback được truyền vào ===
import {useContext,useEffect,useMemo,useRef,useState} from 'react';
import type {ChatDeletionUndo, ChatMessage} from '../../config/chat.config';
import type {OpenProjectSource} from '../../config/projectAnalysis.config';
import {messageTime} from '../../core/utils/messageTime.util';
import {UiLanguageContext,useTranslation} from '../../effects/useTranslation.effect';
import {Icon} from '../ui/Icon';
import {AgentActivityCard} from './AgentActivityCard';
import {AgentActivityGroup} from './AgentActivityGroup';
import {ChatThinking} from './ChatThinking';
import {ChatMarkdown} from './ChatMarkdown';
import {ChatAttachmentList} from './ChatAttachmentList';
import {ProjectAnalysisCard} from './ProjectAnalysisCard';
import {ChatChangesSummary} from './ChatChangesSummary';
import {collectChatChanges} from '../../core/utils/chatChanges.util';
import type {ChatChangeSelection} from '../../config/agentActivity.config';
import type {AgentActivity} from '../../config/chatApi.config';
interface Props {undo?:ChatDeletionUndo;approvalSessionId?:string;onRespondApproval?:(activityId:string,allow:boolean)=>Promise<void>;onRunCode?:(code:string,language:string)=>Promise<CodeRunHandle>;message:ChatMessage;streaming?:boolean;thinkingActive?:boolean;disabled?:boolean;onCopyCode?:(text:string)=>Promise<void>;onCopy?:(id:string)=>Promise<void>;onRegenerate?:()=>void;onOpenProjectSource?:OpenProjectSource;onReviewChanges?:(selection:ChatChangeSelection)=>void;}
export function ChatMessageItem({message,undo,streaming=false,thinkingActive=false,disabled=false,onCopy,onCopyCode,onRunCode,onRegenerate,onRespondApproval,approvalSessionId,onOpenProjectSource,onReviewChanges}:Props){
 // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Phản hồi clipboard thuộc đúng tin đang hiển thị ===
 const t=useTranslation(),language=useContext(UiLanguageContext),alive=useRef(true);
 const [copied,setCopied]=useState(false),[copying,setCopying]=useState(false),[error,setError]=useState('');
 const time=messageTime(message.createdAt,language),author=message.modelName||t('Agent');
 const canReview=message.role==='assistant'&&!streaming&&Boolean(onReviewChanges);
 const changes=useMemo(()=>canReview?collectChatChanges(message.activities):[],[message.activities,canReview]);
 const reviewed=new Set(changes.flatMap(file=>file.operations.map(({activity})=>activity.id)));
 const activities=message.activities??[];
 const pendingId=streaming?activities.find(activity=>activity.status==='pending')?.id:undefined;
 function renderActivity(activity:AgentActivity) {
  return <AgentActivityCard key={activity.id} activity={activity} summaryOnly={reviewed.has(activity.id)} restored={undo?.restored.has(activity.id)} undoDisabled={disabled||streaming} onUndo={undo?.available.has(activity.id)?undo.restore:undefined} onRespondApproval={streaming&&activity.sessionId===approvalSessionId&&activity.requestId===message.id?onRespondApproval:undefined}/>;
 }
 // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Không cập nhật trạng thái clipboard sau khi rời phiên ===
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Copy chỉ chạy khi nhấn icon ===
 async function copy(){if(!onCopy||copying)return;setCopying(true);setError('');try{await onCopy(message.id);if(alive.current)setCopied(true);}catch{if(alive.current){setCopied(false);setError('Could not copy message.');}}finally{if(alive.current)setCopying(false);}}
 // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Icon và tooltip dùng chuẩn chung, giờ nằm ở chân tin nhắn bên trái ===
 return <li data-chat-message-id={message.id} className={`chat-message chat-message--${message.role}`}>
  {message.role==='assistant'&&<div className="chat-message-heading"><span className="chat-message-author">{author}</span></div>}
  {message.thinking&&<ChatThinking content={message.thinking} durationMs={message.thinkingMs} active={thinkingActive} onCopyCode={onCopyCode}/> }
  {message.role==='assistant'&&message.projectAnalysis&&<ProjectAnalysisCard analysis={message.projectAnalysis} onOpen={onOpenProjectSource} />}
  {message.role==='assistant'&&message.projectAnalysis&&message.content&&<p className="project-analysis-model-note">{t('Model notes · Independently unverified')}</p>}
  {message.content&&(message.role==='assistant'?<ChatMarkdown content={message.content} onCopyCode={onCopyCode} onRunCode={onRunCode} runDisabledReason={streaming?'Code is still being generated.':undefined}/>:<div className="chat-message-content">{message.content}</div>)}
  {activities.length>1
    ? <AgentActivityGroup count={activities.length} active={streaming} pendingId={pendingId}>{activities.map(renderActivity)}</AgentActivityGroup>
    : activities.filter(activity=>!reviewed.has(activity.id)).map(renderActivity)}
  {changes.length>0&&onReviewChanges&&<ChatChangesSummary files={changes} undo={undo} undoDisabled={disabled} onOpen={() => onReviewChanges({messageId:message.id})} />}
  {message.attachments&&<ChatAttachmentList attachments={message.attachments}/>}
  {(time||onCopy&&message.content||onRegenerate)&&<footer className="chat-message-footer">
   {time&&<time className="chat-message-time" dateTime={time.iso} data-tooltip={time.full}>{time.short}</time>}
   {(onCopy&&message.content||onRegenerate)&&<div className="chat-message-actions">
   {onCopy&&message.content&&<button type="button" className="ui-icon-button" aria-label={t(copied?'Copied':'Copy message')} data-tooltip={t(copied?'Copied':'Copy message')} disabled={copying} onClick={()=>{void copy();}}><Icon name={copied?'check':'copy'}/></button>}
   {onRegenerate&&<button type="button" className="ui-icon-button" aria-label={t('Regenerate response')} data-tooltip={t('Regenerate response')} disabled={disabled} onClick={onRegenerate}><Icon name="refresh"/></button>}
   <span className="chat-message-copy-status" role="status">{copied?t('Copied'):''}</span>
   </div>}
  </footer>}
  {error&&<p className="ui-field-error" role="alert">{t(error)}</p>}
 </li>;
}
