// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Thẻ chỉ nhận dữ liệu và callback, không gọi API hoặc store ===
import { ChatActivityDetails } from './ChatActivityDetails';
import {useEffect,useMemo,useRef,useState} from 'react';
import {AGENT_TOOL_PRESENTATION} from '../../config/agentActivity.config';
import type {AgentActivity} from '../../config/chatApi.config';
import {highlightCode} from '../../core/utils/highlightCode.util';
import {CodeTokenNode} from './CodeTokenNode';
import {parseAgentDiff} from '../../core/utils/agentDiff.util';
import {AgentDiffView} from './AgentDiffView';
import {AgentActivityResult, WebSourceLinks} from './AgentActivityResult';
import {chatApiError} from '../../core/utils/chatApi.util';
import {useTranslation} from '../../effects/useTranslation.effect';
import {Icon} from '../ui/Icon';
import { CodeModeSteps } from './CodeModeSteps';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Mỗi thẻ đại diện một thao tác thật ===
interface Props {activity:AgentActivity;raw?:boolean;reviewed?:boolean;restored?:boolean;undoDisabled?:boolean;onUndo?:(activityId:string)=>Promise<void>;onRespondApproval?:(activityId:string,allow:boolean)=>Promise<void>;}
const READ_REQUIRED_LOG='Read the current file before changing it again. Use edit_file for a targeted change.';
export function AgentActivityCard({activity:record,raw=false,reviewed=false,onRespondApproval,restored,undoDisabled,onUndo}:Props){
 const directoryConflict=record.preview.name==='create_directory'&&record.status==='blocked'&&record.error==='Directory target already exists';
 const readRequired=record.status==='blocked'&&(record.preview.name==='write_file'||record.preview.name==='edit_file')&&record.error===READ_REQUIRED_LOG;
 const failedExit=record.exitCode!=null&&record.exitCode!==0&&record.status!=='cancelled';
 const activity:AgentActivity=!raw && (directoryConflict||readRequired||failedExit)?{...record,status:'error'}:record;
 // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Khóa ngay lần bấm đầu và bỏ cập nhật khi rời thẻ ===
 const t=useTranslation(),alive=useRef(true),locked=useRef(false);
 const [deciding,setDeciding]=useState(false),[submitted,setSubmitted]=useState(false),[error,setError]=useState('');
 // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Lịch sử không nhận callback nên không thể duyệt lại ===
 const canDecide=activity.status==='pending'&&!!onRespondApproval;
 const preview=activity.preview;
 const toolIcon=AGENT_TOOL_PRESENTATION[preview.name as keyof typeof AGENT_TOOL_PRESENTATION]?.icon ?? 'terminal';
 const commandLanguage=preview.shell==='powershell'||preview.shell==='python'||preview.shell==='java'?preview.shell:'bash';
 const commandTokens=useMemo(()=>raw?[]:highlightCode(preview.command??'',commandLanguage),[raw,preview.command,commandLanguage]);
 const parsed=useMemo(()=>raw||preview.diff===undefined?null:parseAgentDiff(preview.diff),[raw,preview.diff]);
 const showUndo=!reviewed&&preview.name==='delete_file'&&activity.status==='succeeded'&&activity.output==='File deleted.'&&!restored;
 const undoBlocked=!onUndo||undoDisabled||deciding;
 const undoLabel=t(deciding?'Restoring…':'Undo');
 const undoTooltip=t(!onUndo?'The backup for this deletion is unavailable.':undoDisabled?'Wait for the model to finish before restoring this file.':undoLabel);
 const context = raw ? [] : [
  ['sourcePath',preview.sourcePath], ['path',preview.path], ['query',preview.query],
  ['shell',preview.shell], ['workingDirectory',preview.workingDirectory],
 ].flatMap(([key,value])=>value===undefined?[]:[`${key}: ${JSON.stringify(value)}`]);
 // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Chỉ dọn state cục bộ; tuyệt đối không duyệt khi render ===
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Quyết định chỉ gửi qua thao tác rõ ràng của người dùng ===
 async function decide(allow:boolean){
  if(!canDecide||locked.current||!onRespondApproval)return;
  locked.current=true;setDeciding(true);setError('');
  try{await onRespondApproval(activity.id,allow);if(alive.current)setSubmitted(true);}catch(value){locked.current=false;if(alive.current)setError(chatApiError(value));}finally{if(alive.current)setDeciding(false);}
 }
 async function undo(){
  if (!onUndo || undoDisabled || locked.current) return;
  locked.current=true;setDeciding(true);setError('');
  try { await onUndo(activity.id); }
  catch(value) { if(alive.current)setError(chatApiError(value)); }
  finally { locked.current=false;if(alive.current)setDeciding(false); }
 }
 function handleUndo(){void undo();}
 function approve(){void decide(true);}
 function reject(){void decide(false);}
 // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: React escape toàn bộ preview và output do công cụ cung cấp ===
 if (!raw && preview.name === 'record_intent' && activity.output) {
  return <p className="agent-task-intent">
   <Icon name="info" />
   <strong>{t('Task goal')}</strong>
   <span>{activity.output}</span>
  </p>;
 }
 return <section className="agent-activity" data-status={activity.status} aria-label={t('Tool operation')}>
  <div className="agent-activity-frame"><div className="agent-activity-main">
   {raw ? <>
   <ChatActivityDetails className="agent-prompt-document agent-raw-tool" open={canDecide}>
    <summary>
     <Icon name="chevron"/><Icon name={toolIcon}/><code>{preview.name}</code>
     <code className="agent-raw-status">{activity.status}</code>
     {activity.exitCode != null && <code>exitCode {activity.exitCode}</code>}
    </summary>
    <RawPreview preview={preview}/>
    <AgentActivityResult activity={activity} raw/>
   </ChatActivityDetails>
   <WebSourceLinks activity={activity}/>
   </> : <>
   <pre className="agent-activity-source agent-activity-context agent-tool-context" tabIndex={0}><Icon name={toolIcon}/><code>{[preview.name,...context].join('\n')}</code></pre>
   {preview.command!==undefined&&<pre className="agent-activity-source agent-activity-command agent-syntax" tabIndex={0}
    aria-label={t(preview.name==='code_mode'?'Source code':'Command')}><code>{commandTokens.map((token,index)=><CodeTokenNode key={index} token={token}/>)}</code></pre>}
   {preview.requestSource!==undefined&&<pre className="agent-activity-source agent-activity-command" tabIndex={0}
    aria-label={t('Received source')}><code>{preview.requestSource}</code></pre>}
   {preview.requestSourceTruncated&&<p className="agent-activity-metadata">{t('Received source preview was truncated.')}</p>}
   {preview.diff!==undefined&&<AgentDiffView source={preview.diff} parsed={parsed} filename={preview.path}/>}
   {!!preview.steps?.length&&<CodeModeSteps steps={preview.steps}/>}
   <AgentActivityResult activity={activity}/>
   </>}
   {restored&&!reviewed&&<p className="agent-activity-metadata">{t('File restored')}</p>}
  {(canDecide||error)&&<footer className="agent-activity-footer">
   {canDecide&&<div className="agent-activity-decisions">
    <button type="button" className="ui-button" aria-label={t('Approve once')} data-tooltip={t('Approve this operation once')} disabled={deciding||submitted} onClick={approve}><Icon name="check"/> {t('Approve once')}</button>
    <button type="button" className="ui-button is-danger" aria-label={t('Reject')} data-tooltip={t('Reject this operation')} disabled={deciding||submitted} onClick={reject}><Icon name="close"/> {t('Reject')}</button>
    {(deciding||submitted)&&<span role="status">{t(deciding?'Sending decision…':'Decision sent')}</span>}
   </div>}
   {error&&<p className="ui-field-error" role="alert">{t(error)}</p>}
  </footer>}</div>
  {showUndo&&<button type="button" className="agent-undo-button" aria-disabled={!!undoBlocked} data-tooltip={undoTooltip} onClick={handleUndo}><Icon name="restore"/>{undoLabel}</button>}
  </div>
 </section>;
}

// Tool details show original inputs and outputs. The execution journal has its own panel.
function RawPreview({preview}: {preview: AgentActivity['preview']}) {
 const {name, webExcerpt, webTrace, executionInput, executionAction, startedAt, finishedAt, ...fields} = preview;
 return <>{Object.entries(fields).map(([key, value]) => value == null ? null :
  <div className="agent-raw-field" key={key}>
   <span>{key}</span>
   <pre className="agent-activity-source" tabIndex={0}><code>{typeof value === 'string' ? value : JSON.stringify(value)}</code></pre>
  </div>)}</>;
}
