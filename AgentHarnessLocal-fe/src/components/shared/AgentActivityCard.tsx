// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Thẻ chỉ nhận dữ liệu và callback, không gọi API hoặc store ===
import {useEffect,useMemo,useRef,useState} from 'react';
import type {AgentActivity} from '../../config/chatApi.config';
import {AGENT_TOOL_PRESENTATION,AGENT_STATUS_PRESENTATION} from '../../config/agentActivity.config';
import {highlightCode} from '../../core/utils/highlightCode.util';
import {CodeTokenNode} from './CodeTokenNode';
import {parseAgentDiff} from '../../core/utils/agentDiff.util';
import {AgentDiffView} from './AgentDiffView';
import {AgentActivityResult} from './AgentActivityResult';
import {chatApiError} from '../../core/utils/chatApi.util';
import {useTranslation} from '../../effects/useTranslation.effect';
import {Icon} from '../ui/Icon';
import { CopyFileDetails } from './CopyFileDetails';
import { CodeModeSteps } from './CodeModeSteps';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Mỗi thẻ đại diện một thao tác thật ===
interface Props {activity:AgentActivity;restored?:boolean;undoDisabled?:boolean;onUndo?:(activityId:string)=>Promise<void>;onRespondApproval?:(activityId:string,allow:boolean)=>Promise<void>;}
export function AgentActivityCard({activity,onRespondApproval,restored,undoDisabled,onUndo}:Props){
 // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Khóa ngay lần bấm đầu và bỏ cập nhật khi rời thẻ ===
 const t=useTranslation(),alive=useRef(true),locked=useRef(false);
 const [deciding,setDeciding]=useState(false),[submitted,setSubmitted]=useState(false),[error,setError]=useState('');
 // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Lịch sử không nhận callback nên không thể duyệt lại ===
 const canDecide=activity.status==='pending'&&!!onRespondApproval;
 const preview=activity.preview;
 const commandLanguage=preview.shell==='powershell'||preview.shell==='python'?preview.shell:'bash';
 const commandTokens=useMemo(()=>highlightCode(preview.command??'',commandLanguage),[preview.command,commandLanguage]);
 const parsed=useMemo(()=>preview.diff===undefined?null:parseAgentDiff(preview.diff),[preview.diff]);
 const tool=Object.hasOwn(AGENT_TOOL_PRESENTATION,preview.name)?AGENT_TOOL_PRESENTATION[preview.name as keyof typeof AGENT_TOOL_PRESENTATION]:null;
 const status=Object.hasOwn(AGENT_STATUS_PRESENTATION,activity.status)?AGENT_STATUS_PRESENTATION[activity.status as keyof typeof AGENT_STATUS_PRESENTATION]:{label:'Unknown status',icon:'warning' as const};
 const isFileConfirmation=activity.status==='succeeded'&&!activity.error&&activity.exitCode===undefined;
 const confirmation=isFileConfirmation&&preview.name==='write_file'&&activity.output==='File written.'?'File saved'
  :isFileConfirmation&&preview.name==='copy_file'?'File copied'
  :isFileConfirmation&&preview.name==='delete_file'&&activity.output==='File deleted.'?'File deleted'
  :isFileConfirmation&&preview.name==='create_directory'&&activity.output==='Folder created.'?'Folder created':null;
 const showUndo=confirmation==='File deleted'&&!restored;
 const undoBlocked=!onUndo||undoDisabled||deciding;
 const undoLabel=t(deciding?'Restoring…':'Undo');
 const undoTooltip=t(!onUndo?'The backup for this deletion is unavailable.':undoDisabled?'Wait for the model to finish before restoring this file.':deciding?'Restoring…':'Undo');
 const hasResult=!confirmation&&(!!activity.output||!!activity.error||activity.exitCode!==undefined||['running','denied','blocked','cancelled'].includes(activity.status));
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
 return <section className="agent-activity" data-status={activity.status} aria-label={t('Tool operation')}>
  <div className="agent-activity-frame"><div className="agent-activity-main"><details className="agent-activity-panel" open={activity.status==='pending'||activity.status==='running'}>
   <summary>
    <span className="agent-activity-title"><Icon name={tool?.icon??'file'}/><span className="agent-activity-label">{tool?.label ?? preview.name}</span>{preview.path&&<code className="agent-activity-path" data-tooltip={preview.path}>{preview.path}</code>}</span>
    <span className="agent-activity-heading-end">{parsed&&<span className="agent-diff-counts" aria-label={`${parsed.added} ${t('Added lines')}, ${parsed.removed} ${t('Removed lines')}`}><span>+{parsed.added}</span><span>−{parsed.removed}</span></span>}<span className="agent-activity-status" role="status"><Icon name={status.icon}/>{t(restored?'File restored':confirmation??status.label)}</span><Icon name="chevron" className="agent-activity-chevron"/></span>
   </summary>
   <div className="agent-activity-body">
    {preview.name==='copy_file'&&<CopyFileDetails activity={activity}/>}
    {preview.name==='search_files'&&preview.query!==undefined&&<div className="agent-activity-context"><span>{t('Search query')}</span><code data-tooltip={preview.query}>{preview.query}</code></div>}
    {(preview.shell||preview.workingDirectory)&&<div className="agent-activity-context">{preview.shell&&<span className="agent-activity-shell">{preview.shell}</span>}{preview.workingDirectory&&<code data-tooltip={preview.workingDirectory}>{preview.workingDirectory}</code>}</div>}
    {preview.command!==undefined&&<pre className="agent-activity-source agent-activity-command agent-syntax" tabIndex={0} aria-label={t('Command')}><code>{commandTokens.map((token,index)=><CodeTokenNode key={index} token={token}/>)}</code></pre>}
    {preview.name==='code_mode'&&!!preview.steps?.length&&<CodeModeSteps steps={preview.steps}/>}
    {preview.diff!==undefined&&<AgentDiffView source={preview.diff} parsed={parsed} filename={preview.path}/>}
   </div>
  </details>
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
  {hasResult&&<AgentActivityResult activity={activity}/>}
 </section>;
}
