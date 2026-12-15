// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Log gốc và trạng thái thực thi ở chân thẻ ===
import type { AgentActivity } from '../../config/chatApi.config';
import { AGENT_STATUS_PRESENTATION } from '../../config/agentActivity.config';
import { useTranslation } from '../../effects/useTranslation.effect';
import { Icon } from '../ui/Icon';

export function AgentActivityResult({ activity }: { activity: AgentActivity }) {
  const t = useTranslation();
  const { output, error, exitCode, status } = activity;
  const presentation = Object.hasOwn(AGENT_STATUS_PRESENTATION, status)
    ? AGENT_STATUS_PRESENTATION[status as keyof typeof AGENT_STATUS_PRESENTATION]
    : { label: status, icon: 'warning' as const };
  return <div className="agent-activity-result" aria-label={t('Output')}>
    {output && <pre className="agent-activity-source" tabIndex={0}><code>{output}</code></pre>}
    {error && <pre className="agent-activity-source ui-field-error" role="alert" tabIndex={0}><code>{error}</code></pre>}
    <footer>
      <span className="agent-result-status" role="status"><Icon name={presentation.icon}/>{t(presentation.label)}</span>
      {exitCode != null && <code>exitCode: {exitCode}</code>}
    </footer>
  </div>;
}
