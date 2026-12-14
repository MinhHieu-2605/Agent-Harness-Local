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
interface Props {activity:AgentActivity;summaryOnly?:boolean;restored?:boolean;undoDisabled?:boolean;onUndo?:(activityId:string)=>Promise<void>;onRespondApproval?:(activityId:string,allow:boolean)=>Promise<void>;}
const READ_REQUIRED_LOG='Read the current file before changing it again. Use edit_file for a targeted change.';
export function AgentActivityCard({activity:record,summaryOnly=false,onRespondApproval,restored,undoDisabled,onUndo}:Props){
 const directoryConflict=record.preview.name==='create_directory'&&record.status==='blocked'&&record.error==='Directory target already exists';
 const readRequired=record.status==='blocked'&&(record.preview.name==='write_file'||record.preview.name==='edit_file')&&record.error===READ_REQUIRED_LOG;
 const failedExit=record.exitCode!=null&&record.exitCode!==0&&record.status!=='cancelled';
 const activity:AgentActivity=directoryConflict||readRequired||failedExit?{...record,status:'error'}:record;
 // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Khóa ngay lần bấm đầu và bỏ cập nhật khi rời thẻ ===
 const t=useTranslation(),alive=useRef(true),locked=useRef(false);
 const [deciding,setDeciding]=useState(false),[submitted,setSubmitted]=useState(false),[error,setError]=useState('');
 // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Lịch sử không nhận callback nên không thể duyệt lại ===
 const canDecide=!summaryOnly&&activity.status==='pending'&&!!onRespondApproval;
 const preview=activity.preview;
 const commandLanguage=preview.shell==='powershell'||preview.shell==='python'||preview.shell==='java'?preview.shell:'bash';
 const commandTokens=useMemo(()=>highlightCode(preview.command??'',commandLanguage),[preview.command,commandLanguage]);
 const parsed=useMemo(()=>summaryOnly||preview.diff===undefined?null:parseAgentDiff(preview.diff),[preview.diff,summaryOnly]);
 const tool=Object.hasOwn(AGENT_TOOL_PRESENTATION,preview.name)?AGENT_TOOL_PRESENTATION[preview.name as keyof typeof AGENT_TOOL_PRESENTATION]:null;
 const status=Object.hasOwn(AGENT_STATUS_PRESENTATION,activity.status)?AGENT_STATUS_PRESENTATION[activity.status as keyof typeof AGENT_STATUS_PRESENTATION]:{label:'Unknown status',icon:'warning' as const};
 const isFileConfirmation=activity.status==='succeeded'&&!activity.error&&activity.exitCode===undefined;
 const confirmation=isFileConfirmation&&(preview.name==='write_file'||preview.name==='edit_file')&&activity.output==='File written.'?'File saved'
  :isFileConfirmation&&preview.name==='edit_file'&&activity.output==='File edited and verified.'?'File edited and verified'
  :isFileConfirmation&&(preview.name==='write_file'||preview.name==='edit_file')&&activity.output==='File content already matches.'?'File content already matches'
  :isFileConfirmation&&preview.name==='copy_file'?'File copied'
  :isFileConfirmation&&preview.name==='delete_file'&&activity.output==='File deleted.'?'File deleted'
  :isFileConfirmation&&preview.name==='create_directory'&&activity.output==='Folder created.'?'Folder created':null;
 const showUndo=!summaryOnly&&confirmation==='File deleted'&&!restored;
 const undoBlocked=!onUndo||undoDisabled||deciding;
 const undoLabel=t(deciding?'Restoring…':'Undo');
 const undoTooltip=t(!onUndo?'The backup for this deletion is unavailable.':undoDisabled?'Wait for the model to finish before restoring this file.':deciding?'Restoring…':'Undo');
 const hasResult=!summaryOnly&&!confirmation&&(!!activity.output||!!activity.error||activity.exitCode!==undefined||['running','denied','blocked','cancelled','error'].includes(activity.status));
 const isCodeMode=preview.name==='code_mode';
 const existingFolder=preview.name==='create_directory'&&activity.status==='succeeded'&&activity.output==='Folder already exists.';
 const statusLabel=directoryConflict?'Target already exists':existingFolder?'Folder already exists':isCodeMode&&activity.status==='succeeded'?'Ran in read-only box':status.label;
 const hasDetails=!summaryOnly&&(preview.name==='copy_file'||preview.query!==undefined||
  preview.shell!==undefined||preview.workingDirectory!==undefined||preview.command!==undefined||
  preview.diff!==undefined||Boolean(preview.steps?.length));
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
 const heading=<>
    <span className="agent-activity-title"><Icon name={tool?.icon??'file'}/><span className="agent-activity-label">{tool?.label ?? preview.name}</span>{preview.path&&<code className="agent-activity-path" data-tooltip={preview.path}>{preview.path}</code>}</span>
    <span className="agent-activity-heading-end">{parsed&&<span className="agent-diff-counts" aria-label={`${parsed.added} ${t('Added lines')}, ${parsed.removed} ${t('Removed lines')}`}><span>+{parsed.added}</span><span>−{parsed.removed}</span></span>}<span className="agent-activity-status" role="status"><Icon name={status.icon}/>{t(restored?'File restored':confirmation??statusLabel)}</span>{hasDetails&&<Icon name="chevron" className="agent-activity-chevron"/>}</span>
 </>;
 const command=preview.command===undefined?null:<pre className="agent-activity-source agent-activity-command agent-syntax" tabIndex={0} aria-label={t(isCodeMode?'Source code':'Command')}><code>{commandTokens.map((token,index)=><CodeTokenNode key={index} token={token}/>)}</code></pre>;
 return <section className="agent-activity" data-status={activity.status} aria-label={t('Tool operation')}>
  <div className="agent-activity-frame"><div className="agent-activity-main">{hasDetails?<details className="agent-activity-panel" open={activity.status==='pending'||activity.status==='running'}>
   <summary>{heading}</summary>
   <div className="agent-activity-body">
    {preview.name==='copy_file'&&<CopyFileDetails activity={activity}/>}
    {preview.name==='search_files'&&preview.query!==undefined&&<div className="agent-activity-context"><span>{t('Search query')}</span><code data-tooltip={preview.query}>{preview.query}</code></div>}
    {(preview.shell||preview.workingDirectory)&&<div className="agent-activity-context">{preview.shell&&<span className="agent-activity-shell">{preview.shell}</span>}{preview.workingDirectory&&<code data-tooltip={preview.workingDirectory}>{preview.workingDirectory}</code>}</div>}
    {isCodeMode&&!!preview.steps?.length&&<CodeModeSteps steps={preview.steps}/>}
    {isCodeMode&&command
      ? <details className="agent-code-source"><summary><Icon name="chevron" className="agent-activity-chevron"/>{t('Source code')}</summary>{command}</details>
      : command}
    {preview.diff!==undefined&&<AgentDiffView source={preview.diff} parsed={parsed} filename={preview.path}/>}
   </div>
  </details>:<div className="agent-activity-row">{heading}</div>}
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
  {hasResult&&<AgentActivityResult activity={activity} statusLabel={statusLabel}/>}
 </section>;
}
