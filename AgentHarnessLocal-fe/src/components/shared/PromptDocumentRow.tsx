// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Kiểu dữ liệu, bản dịch và biểu tượng ===
import { ChatActivityDetails } from './ChatActivityDetails';
import type { PromptDocument } from '../../config/chatApi.config';
import { useTranslation } from '../../effects/useTranslation.effect';
import { Icon } from '../ui/Icon';
import { XmlCodeView } from './XmlCodeView';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Dữ liệu nguyên văn của một hàng nhật ký ===
interface Props {
  document: Omit<PromptDocument, 'path' | 'status'> & {path?: string; status?: string};
  failed?: boolean;
  catalogQuery?: string;
  operation?: string;
}

export function PromptDocumentRow({document, catalogQuery, operation, failed}: Props) {
  // === [TẦNG 3 - BỐI CẢNH HỆ THỐNG & STORE]: Bản dịch của nhãn ===
  const t = useTranslation();
  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Nguồn và trạng thái hàng nhật ký ===
  const fromModel = catalogQuery !== undefined;
  const error = failed || document.status === 'error';
  const xml = !error && /^\s*(?:```xml[^\S\r\n]*\r?\n\s*)?<(?:[a-z_][\w.:-]*(?=[\s/>])|\?xml\b|!--)/i.test(document.output);

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Hiển thị XML và JSON nguyên văn ===
  return <ChatActivityDetails className="agent-prompt-document">
    <summary>
      <Icon name="chevron" />
      <Icon name={document.path === 'runtime_environment' || !document.path ? 'settings' : fromModel ? 'file' : 'notebook'} />
      <span>{t(fromModel ? 'Model called' : 'Apex loaded')}</span>
      {fromModel && <code>{operation}</code>}
      {document.path && <code>{document.path}</code>}
      {document.status && <code className={error ? 'ui-field-error' : undefined}>{document.status}</code>}
      {document.code && <code>{document.code}</code>}
    </summary>
    {fromModel && <pre className="agent-activity-source agent-activity-context" tabIndex={0}><code>{catalogQuery}</code></pre>}
    {xml ? <XmlCodeView source={document.output} />
      : <pre className={error ? 'agent-activity-source ui-field-error' : 'agent-activity-source'} tabIndex={0}><code>{document.output}</code></pre>}
  </ChatActivityDetails>;
}
