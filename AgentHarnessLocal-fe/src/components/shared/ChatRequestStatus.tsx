// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Trạng thái của request thật, không tạo tin nhắn AI giả ===
import {useTranslation} from '../../effects/useTranslation.effect';
import { ConnectionNoticeDialog } from '../ui/ConnectionNoticeDialog';
import type { AgentActivity } from '../../config/chatApi.config';
import { retryStatus } from '../../core/utils/retryStatus.util';
interface Props {lastActivity?:AgentActivity;pending:boolean;awaitingApproval?:boolean;runningTool?:boolean;runningToolLabel?:string;streaming?:boolean;error?:string;errorCode?:string;canRetry:boolean;onRetry?:()=>void;onReconnect?:()=>void;onDismissError?:(code:string)=>void;}
export function ChatRequestStatus({lastActivity,pending,awaitingApproval=false,runningTool=false,runningToolLabel,streaming=false,error,errorCode,canRetry,onRetry,onReconnect,onDismissError}:Props){
 const t=useTranslation();
 if (!pending && errorCode === 'colab_disconnected' && onReconnect && onDismissError) {
   const dismiss = () => onDismissError(errorCode);
   return <li className="chat-request-state"><ConnectionNoticeDialog title="Connection lost"
     message="The connection to Google Colab is unavailable. Reconnect to continue this chat."
     onLater={dismiss} onReconnect={() => { dismiss(); onReconnect(); }} /></li>;
 }
 const retry = runningTool || awaitingApproval ? undefined : retryStatus(lastActivity, pending, errorCode);
 const retryLabel = retry && t(retry.label)
   .replace('{count}', String(retry.count)).replace('{limit}', String(retry.limit));
 const status = awaitingApproval ? 'Waiting for your approval'
   : runningTool ? (runningToolLabel ?? 'Running tool…')
   : streaming ? 'Receiving response…' : 'Waiting for model…';
 return <li className="chat-request-state">
   {pending && <p className="chat-request-waiting" role="status">
     {!awaitingApproval && <span className="chat-request-activity" aria-hidden="true"><i/><i/><i/></span>}
     <span data-retry-count={retry?.count}>
       {retryLabel ?? t(status)}{retry?.step && <> · {t(retry.step)}</>}
     </span>
   </p>}
   {!pending && (error || retryLabel) && <p className="ui-field-error" role="alert">
     {retryLabel && <span data-retry-count={retry?.count}>{retryLabel}</span>}
     {error && <>{retryLabel && ' · '}{t(error)}</>}
   </p>}
   {!pending && canRetry && onRetry && <button type="button" className="ui-button" onClick={onRetry}>{t('Retry response')}</button>}
 </li>;
}
