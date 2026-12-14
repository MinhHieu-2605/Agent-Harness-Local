// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Trạng thái của request thật, không tạo tin nhắn AI giả ===
import {useTranslation} from '../../effects/useTranslation.effect';
interface Props {pending:boolean;awaitingApproval?:boolean;runningTool?:boolean;runningToolLabel?:string;streaming?:boolean;error?:string;canRetry:boolean;onRetry?:()=>void;}
export function ChatRequestStatus({pending,awaitingApproval=false,runningTool=false,runningToolLabel,streaming=false,error,canRetry,onRetry}:Props){
 const t=useTranslation();
 return <li className="chat-request-state">{pending&&<p className="chat-request-waiting" role="status">{!awaitingApproval&&<span className="chat-request-activity" aria-hidden="true"><i/><i/><i/></span>}<span>{t(awaitingApproval?'Waiting for your approval':runningTool?(runningToolLabel??'Running tool…'):streaming?'Receiving response…':'Waiting for model…')}</span></p>}{!pending&&error&&<p className="ui-field-error" role="alert">{t(error)}</p>}{!pending&&canRetry&&onRetry&&<button type="button" className="ui-button" onClick={onRetry}>{t('Retry response')}</button>}</li>;
}
