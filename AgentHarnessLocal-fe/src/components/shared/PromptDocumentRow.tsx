import type { PromptDocument } from '../../config/chatApi.config';
import { useTranslation } from '../../effects/useTranslation.effect';
import { Icon } from '../ui/Icon';

interface Props {
  document: Pick<PromptDocument, 'output'> & {path?: string};
  failed?: boolean;
  catalogQuery?: string;
  operation?: string;
}

// Chỉ dịch nhãn nguồn. Giữ nguyên chuỗi JSON và XML đã lưu, không dựng lại từ tệp hiện tại.
export function PromptDocumentRow({document, catalogQuery, operation, failed}: Props) {
  const t = useTranslation();
  const fromModel = catalogQuery !== undefined;
  return <details className="agent-prompt-document" open={!document.path || failed}>
    <summary>
      <Icon name="chevron" />
      <Icon name={document.path === 'runtime_environment' || !document.path ? 'settings' : fromModel ? 'file' : 'notebook'} />
      <span>{t(fromModel ? 'Model called' : 'Apex loaded')}</span>
      {fromModel && <code>{operation}</code>}
      {document.path && <code>{document.path}</code>}
    </summary>
    {fromModel && <pre className="agent-activity-source agent-activity-context" tabIndex={0}><code>{catalogQuery}</code></pre>}
    <pre className={failed ? 'agent-activity-source ui-field-error' : 'agent-activity-source'} tabIndex={0}><code>{document.output}</code></pre>
  </details>;
}
