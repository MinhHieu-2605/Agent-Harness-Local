// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Tin nhắn chỉ hiển thị dữ liệu và gọi callback được truyền vào ===
import {Fragment,useContext,useEffect,useMemo,useRef,useState} from 'react';
import type {CodeRunHandle} from '../../config/codeRun.config';
import type {ChatDeletionUndo, ChatMessage} from '../../config/chat.config';
import type {OpenProjectSource} from '../../config/projectAnalysis.config';
import type {ChatChangeSelection} from '../../config/agentActivity.config';
import type {AgentActivity, PromptDocument} from '../../config/chatApi.config';
import {messageTime} from '../../core/utils/messageTime.util';
import {collectChatChanges} from '../../core/utils/chatChanges.util';
import {UiLanguageContext,useTranslation} from '../../effects/useTranslation.effect';
import {Icon} from '../ui/Icon';
import {ModelDiagnostic} from './ModelDiagnostic';
import {PromptDocumentRow} from './PromptDocumentRow';
import {AgentActivityCard} from './AgentActivityCard';
import {AgentActivityGroup} from './AgentActivityGroup';
import type {WebCardState} from '../../core/utils/webProgress.util';
import {WebProgressCard} from './WebProgressCard';
import {ChatActivitySummary} from './ChatActivitySummary';
import {ChatThinking} from './ChatThinking';
import {ChatModelSteps} from './ChatModelSteps';
import {ChatMarkdown} from './ChatMarkdown';
import {ChatAttachmentList} from './ChatAttachmentList';
import {ProjectAnalysisCard} from './ProjectAnalysisCard';
import {ChatChangesSummary} from './ChatChangesSummary';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Props và lệnh tra cứu trong lịch sử ===
const LOOKUP_OPERATIONS = new Set(['check_environment','read_prompt_document','read_tool_catalog','read_skill','read_tool_guide','tool_catalog','get_environment','read_mode']);
interface Props {previousMessage?:ChatMessage;webSteps?:WebCardState;undo?:ChatDeletionUndo;approvalSessionId?:string;onRespondApproval?:(activityId:string,allow:boolean)=>Promise<void>;onRunCode?:(code:string,language:string)=>Promise<CodeRunHandle>;message:ChatMessage;streaming?:boolean;thinkingActive?:boolean;disabled?:boolean;onCopyCode?:(text:string)=>Promise<void>;onCopy?:(id:string)=>Promise<void>;onRegenerate?:()=>void;onOpenProjectSource?:OpenProjectSource;onReviewChanges?:(selection:ChatChangeSelection)=>void;}
// === [TẦNG 9 - HÀM TIỆN ÍCH THUẦN TÚY]: Gắn tài liệu cập nhật vào đúng hoạt động ===
function groupPromptDocuments(documents: PromptDocument[], activities: AgentActivity[]) {
 const linked = new Map<string, PromptDocument[]>();
 const initial: PromptDocument[] = [];
 const activityIds = new Set(activities.map(activity => activity.id));
 const legacyFallback = documents.every(doc => !doc.id)
   ? activities.find(activity => activity.preview.name === 'code_mode_fallback')
   : undefined;
 for (const [index, document] of documents.entries()) {
  const activityId = document.activityId ?? (index === 2 ? legacyFallback?.id : undefined);
  if (activityId && activityIds.has(activityId)) {
   const group = linked.get(activityId) ?? [];
   group.push(document);
   linked.set(activityId, group);
  } else {
   initial.push(document);
  }
 }
 return {initial, linked};
}

export function ChatMessageItem({message,previousMessage,webSteps,undo,streaming=false,thinkingActive=false,disabled=false,onCopy,onCopyCode,onRunCode,onRegenerate,onRespondApproval,approvalSessionId,onOpenProjectSource,onReviewChanges}:Props){
 // === [TẦNG 3 - BỐI CẢNH HỆ THỐNG & STORE]: Ngôn ngữ của phiên giao diện ===
 const t=useTranslation(),language=useContext(UiLanguageContext);
 // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Phản hồi clipboard thuộc đúng tin đang hiển thị ===
 const alive=useRef(true);
 const [copied,setCopied]=useState(false),[copying,setCopying]=useState(false),[error,setError]=useState('');
 // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Thông tin tin nhắn và thứ tự nhật ký ===
 const time=messageTime(message.createdAt,language),author=message.modelName||t('Agent');
 const canReview=message.role==='assistant'&&!streaming&&Boolean(onReviewChanges);
 const changes=useMemo(()=>canReview?collectChatChanges(message.activities):[],[message.activities,canReview]);
 const reviewed=new Set(changes.flatMap(file=>file.operations.map(({activity})=>activity.id)));
 const modelSteps=message.modelSteps;
 const activities=message.activities?.filter(item=>item.preview.name!=='model_diagnostic')??[];
 const documents=message.promptDocuments??[];
 const logCount=activities.length+documents.length;
 // Keep the initial document rows mounted when the first model step arrives.
 const waitingForStep=streaming && documents.length>0 && !message.activities?.length && !message.thinking;
 const promptLog = groupPromptDocuments(documents, activities);
 const pendingId=streaming?activities.find(activity=>activity.status==='pending')?.id:undefined;
 // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Không cập nhật trạng thái clipboard sau khi rời phiên ===
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Copy chỉ chạy khi nhấn icon ===
 async function copy(){if(!onCopy||copying)return;setCopying(true);setError('');try{await onCopy(message.id);if(alive.current)setCopied(true);}catch{if(alive.current){setCopied(false);setError('Could not copy message.');}}finally{if(alive.current)setCopying(false);}}
 function openLatestChanges(){onReviewChanges?.({messageId:message.id});}
 // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Icon và tooltip dùng chuẩn chung, giờ nằm ở chân tin nhắn bên trái ===
 function renderActivity(activity:AgentActivity) {
  if(!modelSteps?.length && LOOKUP_OPERATIONS.has(activity.preview.name) && activity.preview.query!==undefined){
   return <PromptDocumentRow key={activity.id}
    document={{path:activity.preview.path,output:activity.output||activity.error||'',status:activity.status}}
    operation={activity.preview.name} catalogQuery={activity.preview.query} failed={activity.status==='error'}/>;
  }
  return <AgentActivityCard key={activity.id} activity={activity} raw={!!modelSteps?.length} reviewed={reviewed.has(activity.id)} restored={undo?.restored.has(activity.id)} undoDisabled={disabled||streaming} onUndo={undo?.available.has(activity.id)?undo.restore:undefined} onRespondApproval={streaming&&activity.sessionId===approvalSessionId&&activity.requestId===message.id?onRespondApproval:undefined}/>;
 }
 return <li data-chat-message-id={message.id} className={`chat-message chat-message--${message.role}`}>
  {message.role==='assistant'&&<div className="chat-message-heading"><span className="chat-message-author">{author}</span></div>}
  <ChatActivitySummary message={message} previousMessage={previousMessage} streaming={streaming} webSteps={webSteps}>
  {modelSteps?.length || waitingForStep ? <ChatModelSteps steps={modelSteps??[]} activities={message.activities??[]}
    initial={promptLog.initial} linked={promptLog.linked} renderActivity={renderActivity}
    thinkingActive={thinkingActive} streaming={streaming}/> : <>
  {message.thinking&&<ChatThinking content={message.thinking} durationMs={message.thinkingMs} active={thinkingActive}/> }
  {message.activities?.filter(item=>item.preview.name==='model_diagnostic').map(item=><ModelDiagnostic key={item.id} activity={item}/>)}
  {logCount>1||documents.length>0
    ? <AgentActivityGroup count={logCount} active={streaming} pendingId={pendingId}>
       {promptLog.initial.map(doc => <PromptDocumentRow key={doc.id ?? doc.path} document={doc} />)}
       {activities.map(activity => <Fragment key={activity.id}>
         {renderActivity(activity)}
         {promptLog.linked.get(activity.id)?.map(doc => <PromptDocumentRow key={doc.id ?? doc.path} document={doc} />)}
       </Fragment>)}
      </AgentActivityGroup>
    : activities.map(renderActivity)}
  </>}
  {webSteps ? <WebProgressCard {...webSteps} streaming={streaming} paused={!!message.interrupted} content={message.content}/> : null}
  </ChatActivitySummary>
  {message.role==='assistant'&&message.projectAnalysis&&<ProjectAnalysisCard analysis={message.projectAnalysis} onOpen={onOpenProjectSource} />}
  {message.role==='assistant'&&message.projectAnalysis&&message.content&&<p className="project-analysis-model-note">{t('Model notes · Independently unverified')}</p>}
  {message.content&&(message.role==='assistant'?<ChatMarkdown content={message.content} onCopyCode={onCopyCode} onRunCode={onRunCode} runDisabledReason={streaming?'Code is still being generated.':undefined}/>:<div className="chat-message-content">{message.content}</div>)}
  {changes.length>0&&onReviewChanges&&<ChatChangesSummary files={changes} undo={undo} undoDisabled={disabled} onOpen={openLatestChanges} />}
  {message.attachments&&<ChatAttachmentList attachments={message.attachments}/>}
  {(time||onCopy&&message.content||onRegenerate)&&<footer className="chat-message-footer">
   {time&&<time className="chat-message-time" dateTime={time.iso} data-tooltip={time.full}>{time.short}</time>}
   {(onCopy&&message.content||onRegenerate)&&<div className="chat-message-actions">
   {onCopy&&message.content&&<button type="button" className="ui-icon-button" aria-label={t(copied?'Copied':'Copy message')} data-tooltip={t(copied?'Copied':'Copy message')} disabled={copying} onClick={copy}><Icon name={copied?'check':'copy'}/></button>}
   {onRegenerate&&<button type="button" className="ui-icon-button" aria-label={t('Regenerate response')} data-tooltip={t('Regenerate response')} disabled={disabled} onClick={onRegenerate}><Icon name="refresh"/></button>}
   <span className="chat-message-copy-status" role="status">{copied?t('Copied'):''}</span>
   </div>}
  </footer>}
  {error&&<p className="ui-field-error" role="alert">{t(error)}</p>}
 </li>;
}
