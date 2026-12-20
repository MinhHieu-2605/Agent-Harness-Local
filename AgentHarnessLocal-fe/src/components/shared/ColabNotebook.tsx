// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Thành phần hiển thị notebook và trạng thái kết nối ===
import { useContext, useMemo, useState } from 'react';
import type { FormEvent, MouseEvent } from 'react';
import type { ColabMcpStatus } from '../../config/colab.config';
import { highlightCode } from '../../core/utils/highlightCode.util';
import { UiLanguageContext, useTranslation } from '../../effects/useTranslation.effect';
import { Icon } from '../ui/Icon';
import { SettingsFormDialog } from '../ui/SettingsFormDialog';
import { CodeTokenNode } from './CodeTokenNode';
import notebookSource from '../../assets/notebooks/apex-colab-qwen3.ipynb?raw';
import { selectionSource, useSelectedColabModels } from '../../core/services/colabModels.service';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Nhãn và dữ liệu tĩnh của notebook mẫu ===
const NOTEBOOK_FILENAME = 'apex-colab-qwen3.ipynb';
const CODE_TITLES: Record<string, string> = {
  'check-gpu': 'Check GPU',
  'install': 'Install dependencies',
  'choose-models': 'Choose models',
  'free-memory': 'Release unused models',
  'model-loader': 'Prepare the model loader',
  'load-model': 'Load the models',
  'test-agent': 'Prepare a test request',
  'test-response': 'Test two agents in parallel',
};
const CONNECTION_LABELS: Record<ColabMcpStatus['phase'], string> = {
  idle: '',
  starting: 'Connecting to Colab…',
  waiting: 'Connecting to Colab…',
  connected: 'Colab MCP connected',
  disconnected: 'Colab MCP disconnected',
  error: 'Could not start Colab MCP.',
};
const NOTEBOOK_LABELS: Record<NonNullable<ColabMcpStatus['notebook']>, string> = {
  loading: 'Sending notebook cells…',
  ready: 'Notebook ready',
  error: 'Could not send the notebook cells. Open Colab again to retry.',
};

interface NotebookCell {
  id: string;
  cell_type: string;
  source: string[];
}
const notebook = JSON.parse(notebookSource) as { cells: NotebookCell[] };
function buildNotebook(selection: string) {
  const view = {...notebook, cells: notebook.cells.map(cell => cell.id === 'choose-models'
    ? {...cell, source: selection.split(/(?<=\n)/)} : cell)};
  const notebookUrl = 'data:application/x-ipynb+json;charset=utf-8,' + encodeURIComponent(JSON.stringify(view, null, 2));
  const cells = view.cells.filter(cell => cell.cell_type === 'code').map(cell => {
    const code = cell.source.join('').replace(/^#@title .*\n/, '');
    return {id: cell.id, code, tokens: highlightCode(code, 'python')};
  });
  return { cells, notebookUrl };
}

interface Props {
  status: ColabMcpStatus | null;
  notebookId?: string;
  url: string;
  onOpen: () => Promise<void> | undefined;
  onSaveLink: (draft: string) => string;
  onCopyCode: (text: string) => Promise<void>;
}

export function ColabConnectionStatus({ status }: { status: ColabMcpStatus }) {
  const language = useContext(UiLanguageContext);
  const t = useTranslation();
  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Chỉ hiện giờ khi runtime đã kết nối ===
  const connectedAt = status.phase === 'connected' && status.connectedAt != null
    ? new Date(status.connectedAt) : null;
  const pending = status.phase === 'starting' || status.phase === 'waiting';
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Ẩn thanh trạng thái trước khi bắt đầu kết nối ===
  if (status.phase === 'idle') return null;

  return (
    <div className="colab-mcp-status" data-phase={status.phase} role="status">
      <Icon name={pending ? 'refresh' : status.phase === 'connected' ? 'check' : 'close'} />
      <span>{t(status.error ?? CONNECTION_LABELS[status.phase])}</span>
      {connectedAt && <time dateTime={connectedAt.toISOString()}>
        {new Intl.DateTimeFormat(language === 'vi' ? 'vi-VN' : 'en-GB', {
          hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
        }).format(connectedAt)}
      </time>}
      {status.notebook && <span className="colab-mcp-notebook-status" data-state={status.notebook}>
        {t(NOTEBOOK_LABELS[status.notebook])}
      </span>}
    </div>
  );
}

function ColabCell({ cell, onCopyCode }: { cell: ReturnType<typeof buildNotebook>['cells'][number]; onCopyCode: Props['onCopyCode'] }) {
  const t = useTranslation();
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Mỗi cell giữ trạng thái mở và phản hồi sao chép ===
  const [open, setOpen] = useState(true);
  const [status, setStatus] = useState<'idle' | 'copied' | 'error'>('idle');
  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Đổi nhãn khi đã sao chép ===
  const copyLabel = t(status === 'copied' ? 'Copied' : 'Copy code');

  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Gửi code qua callback của trang ===
  async function copy() {
    try {
      await onCopyCode(cell.code);
      setStatus('copied');
    } catch {
      setStatus('error');
    }
  }

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Cell Python và nút sao chép ===
  return (
    <details className="colab-cell" open={open} onToggle={event => setOpen(event.currentTarget.open)}>
      <summary><span>{t(CODE_TITLES[cell.id])}</span><Icon name="chevron" /></summary>
      <div className="colab-cell-code">
        <div className="colab-cell-toolbar">
          <span>Python</span>
          <button className="ui-icon-button" type="button" onClick={copy} aria-label={copyLabel} data-tooltip={copyLabel}>
            <Icon name={status === 'copied' ? 'check' : 'copy'} />
          </button>
        </div>
        <pre className="code-source" tabIndex={0}><code>{cell.tokens.map((token, index) => <CodeTokenNode key={index} token={token} />)}</code></pre>
        {status === 'error' && <p className="ui-field-error" role="alert">{t('Could not copy code.')}</p>}
      </div>
    </details>
  );
}

export function ColabNotebook({ status, notebookId, url, onOpen, onSaveLink, onCopyCode }: Props) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Chỉ giữ bản nháp của hộp thoại ===
  const t = useTranslation();
  const selection = selectionSource(useSelectedColabModels());
  const {cells, notebookUrl} = useMemo(() => buildNotebook(selection), [selection]);
  const [linkDraft, setLinkDraft] = useState<string | null>(null);
  const [linkError, setLinkError] = useState('');

  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Giữ link web khi không có launcher native ===
  function editNotebookLink() {
    setLinkError('');
    setLinkDraft(notebookId ? url : '');
  }

  function saveNotebookLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const error = onSaveLink(linkDraft ?? '');
    if (error) setLinkError(error);
    else setLinkDraft(null);
  }

  function openColab(event: MouseEvent<HTMLAnchorElement>) {
    const opening = onOpen();
    if (!opening) return;
    event.preventDefault();
    return opening;
  }

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Toolbar, trạng thái và các cell luôn mở lúc đầu ===
  return (
    <>
      <header className="colab-heading">
        <Icon name="colab" className="colab-logo" />
        <div>
          <h1 id="colab-title">Google Colab</h1>
          <p>{t('Run a model on a Colab GPU and use its API in Apex Local.')}</p>
        </div>
        <a className="ui-button ui-button-primary colab-launch" href={url} target="_blank" rel="noopener noreferrer" onClick={openColab}>
          {t('Open Google Colab')} <Icon name="open-window" />
        </a>
      </header>
      {status && <ColabConnectionStatus status={status} />}
      <section className="colab-notebook" aria-labelledby="colab-notebook-title">
        <div className="colab-action">
          <Icon name="notebook" />
          <div>
            <h2 id="colab-notebook-title">{t('Notebook')}</h2>
            <div className="colab-notebook-meta">Qwen3 · 0.6B / 1.7B / 4B / 8B</div>
          </div>
          <div className="colab-notebook-actions">
            <a className="ui-button" href={notebookUrl} download={NOTEBOOK_FILENAME}>{t('Download notebook')}</a>
            <button type="button" className="ui-button" onClick={editNotebookLink}>
              {t(notebookId ? 'Change notebook link' : 'Use my own notebook')}
            </button>
          </div>
        </div>
        <div className="colab-notebook-cells">
          {cells.map(cell => <ColabCell key={cell.id} cell={cell} onCopyCode={onCopyCode} />)}
        </div>
      </section>
      {linkDraft !== null && <SettingsFormDialog title="Notebook link" busy={false} error={linkError} onClose={() => setLinkDraft(null)} onSubmit={saveNotebookLink}>
        <label className="ui-field">
          <span>{t('Colab notebook link')}</span>
          <input className="ui-input" type="url" value={linkDraft} maxLength={2048}
            placeholder="https://colab.research.google.com/drive/…" spellCheck={false}
            onChange={event => {setLinkDraft(event.target.value); setLinkError('');}} />
        </label>
        <p className="model-form-hint">{t('Leave the link blank to open the sample notebook.')}</p>
      </SettingsFormDialog>}
    </>
  );
}
