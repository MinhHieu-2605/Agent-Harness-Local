// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Log gốc và trạng thái thực thi ở chân thẻ ===
import { MemoryCodeView } from './MemoryCodeView';
import { XmlCodeView } from './XmlCodeView';
import { WebLogBlock } from './WebLogBlock';
import { ChatActivityDetails } from './ChatActivityDetails';
import type { AgentActivity } from '../../config/chatApi.config';
import { AGENT_STATUS_PRESENTATION } from '../../config/agentActivity.config';
import { useTranslation } from '../../effects/useTranslation.effect';
import { Icon } from '../ui/Icon';
import { ChatSourceLink } from './ChatSourceLink';
import { webAddress } from '../../core/utils/webProgress.util';

// === [TẦNG 9 - HÀM TIỆN ÍCH THUẦN TÚY]: Chỉ tạo liên kết HTTPS từ danh sách nguồn của backend ===
function webSources({preview, output, status}: AgentActivity) {
  if (!preview.name.startsWith('web_')) return [];
  // Only the first entry of API/browser logs describes a source. The rest is page data.
  const single = preview.name === 'web_api' || preview.name === 'web_browser';
  const links = new Map<string, string>();
  for (const entry of output.split('\n\n', single ? 1 : undefined)) {
    const [title, address] = entry.split('\n', 2);
    const url = webAddress(address);
    if (url && !links.has(url)) links.set(url, title);
  }
  if (links.size === 0 && status === 'succeeded' && preview.webSource) {
    const url = webAddress(preview.webSource.url);
    if (url) links.set(url, preview.webSource.title);
  }
  return Array.from(links, ([url, title]) => ({url, title, host: new URL(url).hostname}));
}

export function WebSourceLinks({activity, sources = webSources(activity)}: {
  activity: AgentActivity;
  sources?: ReturnType<typeof webSources>;
}) {
  const t = useTranslation();
  if (!sources.length) return null;
  return <ul className="agent-web-sources" aria-label={t('Web sources')}>
    {sources.map(({url, title, host}) => <li key={url}>
      <ChatSourceLink href={url}>
        <span className="agent-source-host">{host}</span>
        {title && title !== host && <span className="agent-source-title">{activity.status === 'error' ? t(title) : title}</span>}
        <Icon name="open-window"/>
      </ChatSourceLink>
    </li>)}
  </ul>;
}

export function AgentActivityResult({ activity, raw = false }: { activity: AgentActivity; raw?: boolean }) {
  const t = useTranslation();
  const { output, error, exitCode, status } = activity;
  const isWeb = activity.preview.name.startsWith('web_');
  const trace = (raw || isWeb) ? activity.preview.webTrace : undefined;
  const readSucceeded = activity.preview.name === 'web_fetch' && status === 'succeeded';
  const excerpt = (raw || readSucceeded) ? activity.preview.webExcerpt : undefined;
  const hasData = !raw && ['web_api', 'web_browser'].includes(activity.preview.name) && status === 'succeeded';
  const payload = hasData && !trace ? output.split('\n\n').slice(1) : [];
  const sources = raw ? [] : webSources(activity);
  const webErrorCode = isWeb && !raw ? error?.match(/^\d{3} ([A-Z_]+)/)?.[1] : undefined;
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
  const tool = activity.preview.name;
  const memoryKind = ['update_memory', 'read_execution_memory'].includes(tool) ? 'execution'
    : ['save_memory', 'search_memory', 'read_memory'].includes(tool) ? 'store' : undefined;
  const toolDocument = status === 'succeeded' &&
    ['read_prompt_document', 'read_tool_catalog', 'read_tool_guide', 'read_skill'].includes(tool);
  const memoryFlow = status === 'succeeded' && memoryKind
    ? (tool === 'read_memory' || tool === 'search_memory' ? 'input' : 'output')
    : undefined;
  return <div className="agent-activity-result" aria-label={t('Output')}>
    {sources.length > 0 ? <WebSourceLinks activity={activity} sources={sources}/>
      : output && (memoryKind ? <MemoryCodeView source={output} kind={memoryKind} flow={memoryFlow}/>
        : toolDocument ? <XmlCodeView source={output} embeddedInJson/>
        : <pre className="agent-activity-source" tabIndex={0}><code>{!raw && tool === 'code_mode_fallback' ? t(output) : output}</code></pre>)}
    {!trace && hasData && payload.length > 0 && <ChatActivityDetails className="agent-prompt-document ui-result-branch model-raw-response">
      <summary><Icon name="chevron" /><span>{t('Tool response')}</span></summary>
      <pre className="agent-activity-source" tabIndex={0}><code>{payload.join('\n\n')}</code></pre>
    </ChatActivityDetails>}
    {!raw && readSucceeded && !excerpt?.text && <p className="agent-activity-metadata">{t('This log has no saved page text.')}</p>}
    {(trace || excerpt?.text) && <div className="agent-web-trace">
      {excerpt?.text && <WebLogBlock label={t('Extracted page text')} icon="file" data={excerpt}/>}
      {trace && <>
        <WebLogBlock label={t('Tool input')} icon="terminal" data={trace.input}/>
        {trace.responses.map(({url, status, contentType, body}, index) => <div className="agent-web-response" key={index}>
          <WebLogBlock label={t('HTTP response') + ' ' + (index + 1)} icon="http-response"
            data={{text: JSON.stringify({url, status, contentType}, null, 2), truncated: false}}/>
          {body ? <WebLogBlock label={t('Response body')} icon="response-body" data={body}/>
            : !raw && <p className="agent-activity-metadata">{t('No response body was read.')}</p>}
        </div>)}
        {trace.result && <WebLogBlock label={t('Tool result for model')} icon="tool-output" data={trace.result}/>}
      </>}
    </div>}
    {displayError && <pre className="agent-activity-source ui-field-error" role="alert" tabIndex={0}><code>{displayError}</code></pre>}
    {recovery && <p className="agent-activity-metadata">{recovery}</p>}
    {!raw && <footer>
      <span className="agent-result-status" role="status"><Icon name={presentation.icon}/>{t(presentation.label)}</span>
      {exitCode != null && <code>exitCode: {exitCode}</code>}
    </footer>}
  </div>;
}
