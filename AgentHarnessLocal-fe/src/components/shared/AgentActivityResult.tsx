// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Log gốc và trạng thái thực thi ở chân thẻ ===
import type { AgentActivity, WebLogText } from '../../config/chatApi.config';
import type { IconName } from '../../config/navigation.config';
import { AGENT_STATUS_PRESENTATION } from '../../config/agentActivity.config';
import { useTranslation } from '../../effects/useTranslation.effect';
import { Icon } from '../ui/Icon';
import { ChatSourceLink } from './ChatSourceLink';

// === [TẦNG 9 - HÀM TIỆN ÍCH THUẦN TÚY]: Chỉ tạo liên kết HTTPS từ danh sách nguồn của backend ===
function webSources(output: string) {
  return output.split('\n\n').flatMap(entry => {
    const [title, address] = entry.split('\n');
    if (!address) return [];
    try {
      const url = new URL(address);
      return url.protocol === 'https:' && !url.username && !url.password
        ? [{ title: title || url.hostname, url: url.href }]
        : [];
    } catch {
      return [];
    }
  });
}

function responseBodyIcon(contentType?: string | null): IconName {
  const mime = contentType?.split(';')[0].trim().toLowerCase();
  if (mime === 'text/html' || mime === 'application/xhtml+xml') return 'file-html';
  if (mime === 'application/json' || mime?.endsWith('+json')) return 'file-json';
  if (mime === 'text/xml' || mime === 'application/xml' || mime?.endsWith('+xml')) return 'file-code';
  return 'file-log';
}

function WebLogBlock({ label, icon, data, json = false }: { label: string; icon: IconName; data: WebLogText; json?: boolean }) {
  let text = data.text;
  if (json && !data.truncated) {
    try { text = JSON.stringify(JSON.parse(text), null, 2); } catch { /* Retain the recorded text. */ }
  }
  return <section className="agent-web-log-block" aria-label={label}>
    <div className="agent-web-log-heading">
      <Icon name={icon}/>
      <strong>{label}</strong>
    </div>
    <pre className="agent-activity-source agent-web-excerpt" tabIndex={0}><code>{text}</code></pre>
  </section>;
}

export function AgentActivityResult({ activity }: { activity: AgentActivity }) {
  const t = useTranslation();
  const { output, error, exitCode, status } = activity;
  const isWeb = activity.preview.name.startsWith('web_');
  const trace = isWeb ? activity.preview.webTrace : undefined;
  const readSucceeded = activity.preview.name === 'web_fetch' && status === 'succeeded';
  const excerpt = readSucceeded ? activity.preview.webExcerpt : undefined;
  const hasData = ['web_api', 'web_browser'].includes(activity.preview.name) && status === 'succeeded';
  const [links, ...payload] = hasData ? output.split('\n\n') : [output];
  const sources = isWeb ? webSources(links) : [];
  const webErrorCode = isWeb ? error?.match(/^\d{3} ([A-Z_]+)/)?.[1] : undefined;
  const webErrorParts = webErrorCode ? error?.match(/^(\d{3} [A-Z_]+) · (No repeat request\. )?(.*)$/) : undefined;
  const displayError = webErrorParts
    ? [webErrorParts[1], webErrorParts[2] && t('No repeat request.'), t(webErrorParts[3])].filter(Boolean).join(' · ')
    : error;
  const recovery = webErrorCode === 'SEARCH_BLOCKED'
    ? t('Use relevant earlier results, verify in the browser, or try another search source.')
    : sources.length > 0 && webErrorCode
      ? t('Try another source, or open and attach this page if you need this exact source.')
      : undefined;
  const presentation = Object.hasOwn(AGENT_STATUS_PRESENTATION, status)
    ? AGENT_STATUS_PRESENTATION[status as keyof typeof AGENT_STATUS_PRESENTATION]
    : { label: status, icon: 'warning' as const };
  return <div className="agent-activity-result" aria-label={t('Output')}>
    {sources.length > 0 ? <ul className="agent-web-sources" aria-label={t('Web sources')}>
      {sources.map(source => <li key={source.url}>
        <ChatSourceLink href={source.url}>{t(source.title)}</ChatSourceLink>
      </li>)}
    </ul> : output && <pre className="agent-activity-source" tabIndex={0}><code>{activity.preview.name === 'code_mode_fallback' ? t(output) : output}</code></pre>}
    {!trace && hasData && payload.length > 0 && <details className="agent-prompt-document ui-result-branch model-raw-response">
      <summary><Icon name="chevron" /><span>{t('Tool response')}</span></summary>
      <pre className="agent-activity-source" tabIndex={0}><code>{payload.join('\n\n')}</code></pre>
    </details>}
    {readSucceeded && !excerpt?.text && <p className="agent-activity-metadata">{t('This log has no saved page text.')}</p>}
    {(trace || excerpt?.text) && <div className="agent-web-trace">
      {excerpt?.text && <WebLogBlock label={t('Extracted page text')} icon="file" data={excerpt}/>}
      {trace && <>
        <WebLogBlock label={t('Tool input')} icon="terminal" data={trace.input} json/>
        {trace.responses.map(({url, status, contentType, body}, index) => <div className="agent-web-response" key={index}>
          <WebLogBlock label={t('HTTP response') + ' ' + (index + 1)} icon="web-layout"
            data={{text: JSON.stringify({url, status, contentType}, null, 2), truncated: false}}/>
          {body ? <WebLogBlock label={t('Response body')} icon={responseBodyIcon(contentType)} data={body}/>
            : <p className="agent-activity-metadata">{t('No response body was read.')}</p>}
        </div>)}
        {trace.result && <WebLogBlock label={t('Tool result for model')} icon="chip" data={trace.result} json/>}
      </>}
    </div>}
    {displayError && <pre className="agent-activity-source ui-field-error" role="alert" tabIndex={0}><code>{displayError}</code></pre>}
    {recovery && <p className="agent-activity-metadata">{recovery}</p>}
    <footer>
      <span className="agent-result-status" role="status"><Icon name={presentation.icon}/>{t(presentation.label)}</span>
      {exitCode != null && <code>exitCode: {exitCode}</code>}
    </footer>
  </div>;
}
