// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Phản hồi lỗi là văn bản, không phân tích Markdown hoặc liên kết ===
import { ChatActivityDetails } from './ChatActivityDetails';
import type { AgentActivity } from '../../config/chatApi.config';
import { diagnosticCode } from '../../core/utils/modelHttpError.util';
import { useTranslation } from '../../effects/useTranslation.effect';
import { Icon } from '../ui/Icon';

// === [TẦNG 5 - DỮ LIỆU HIỂN THỊ]: Giữ nguyên log khi gặp bản ghi cũ ===
export function ModelDiagnostic({activity, collapsed = false}: {activity: AgentActivity; collapsed?: boolean}) {
  const t = useTranslation();
  const metadata = activity.preview.query ?? '';
  let code = '';
  let retrying = false;
  let encoded = false;
  let attempt = '';
  let outcome = '';
  let accepted = false;
  try {
    const fields = JSON.parse(metadata);
    const detail = fields?.tool_error;
    const issues: unknown[] = Array.isArray(detail?.issues) ? detail.issues : [];
    const names = issues.map(issue => typeof issue === 'object' && issue && 'field' in issue ? issue.field : null)
      .filter((name): name is string => typeof name === 'string');
    const label = typeof detail?.code === 'string'
      ? [detail.code, typeof detail.tool === 'string' && detail.tool, names.join(', ')].filter(Boolean).join(' · ')
      : typeof fields?.error === 'string' ? fields.error : '';
    code = diagnosticCode(fields?.http_status, label);
    if (Number.isInteger(fields?.retry_count) && Number.isInteger(fields?.retry_limit)) {
      attempt = fields.retry_count === 0 ? t('Initial response')
        : t('Retry {count}/{limit}').replace('{count}', String(fields.retry_count)).replace('{limit}', String(fields.retry_limit));
    }
    accepted = fields?.stop_reason === 'accepted';
    if (accepted) outcome = t('Response accepted');
    if (fields?.stop_reason === 'repeated_call') outcome = t('Repeated call');
    if (fields?.stop_reason === 'retry_limit') outcome = t('Retry limit reached');
    encoded = fields?.raw_encoding === 'base64';
    retrying = fields?.retrying === true;
  } catch { /* Vẫn cho xem bản ghi thô. */ }

  // === [TẦNG 10 - HIỂN THỊ]: Tách thông tin lỗi và dữ liệu từ nhà cung cấp ===
  return <div className="model-diagnostic">
    <ChatActivityDetails className="agent-prompt-document agent-activity-main" open={!collapsed}>
      <summary className="model-diagnostic-summary">
        <Icon name="chevron" />
        <span className="model-diagnostic-heading">
          <span className="model-diagnostic-identity">
            <strong>{t('Model response')}</strong>
            {attempt && <span className="model-diagnostic-attempt">{attempt}</span>}
          </span>
          {(code || outcome || retrying) && <span className="model-diagnostic-status">
            {code && <code className="model-diagnostic-code" data-tone={accepted ? 'success' : 'error'}>{code}</code>}
            {outcome && <span data-tone={accepted ? 'success' : 'warning'}>{outcome}</span>}
            {retrying && <span data-tone="retry">{t('Automatic retry')}</span>}
          </span>}
        </span>
      </summary>
      <pre className="agent-activity-source agent-activity-context" tabIndex={0}><code>{metadata}</code></pre>
    </ChatActivityDetails>
    <ChatActivityDetails className="agent-prompt-document ui-result-branch model-raw-response" open={!collapsed}>
      <summary>
        <Icon name="chevron" />
        <span>{t('Raw response')}</span>
        {encoded && <code>Base64</code>}
      </summary>
      {activity.output
        ? <pre className="agent-activity-source" tabIndex={0} aria-label={t('Raw response')}><code>{activity.output}</code></pre>
        : <div className="agent-activity-metadata">{t('No response body received.')}</div>}
    </ChatActivityDetails>
  </div>;
}
