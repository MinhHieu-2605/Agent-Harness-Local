// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Kết quả là nhánh riêng, không phụ thuộc trạng thái thu gọn code ===
import type {AgentActivity} from '../../config/chatApi.config';
import {AGENT_STATUS_PRESENTATION} from '../../config/agentActivity.config';
import {useTranslation} from '../../effects/useTranslation.effect';
import {Icon} from '../ui/Icon';
interface Props {activity:AgentActivity;statusLabel?:string;}
export function AgentActivityResult({activity,statusLabel}:Props){
 const t=useTranslation();
 const status=Object.hasOwn(AGENT_STATUS_PRESENTATION,activity.status)?AGENT_STATUS_PRESENTATION[activity.status as keyof typeof AGENT_STATUS_PRESENTATION]:{label:'Unknown status',icon:'warning' as const};
 return <details className="agent-activity-result ui-result-branch" open aria-label={t('Output')}>
  <summary><Icon name="terminal"/><span>{t('Output')}</span><Icon name="chevron" className="agent-result-chevron"/></summary>
  {activity.output&&<pre className="agent-activity-source" tabIndex={0}>{activity.output}</pre>}
  {activity.error&&<pre className="agent-activity-source ui-field-error" role="alert" tabIndex={0}>{activity.error}</pre>}
  <footer><span className="agent-result-status"><Icon name={status.icon}/>{t(statusLabel??status.label)}</span>{activity.exitCode!==undefined&&<span>{t('Exit code')} <code>{activity.exitCode}</code></span>}</footer>
 </details>;
}
