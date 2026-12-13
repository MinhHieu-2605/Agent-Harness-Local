import { useId, useMemo, useRef, useState } from 'react';
import { AGENT_TOOL_PRESENTATION, CHAT_CHANGES_PREVIEW_FILES } from '../../config/agentActivity.config';
import type { AgentDiffRow } from '../../config/agentActivity.config';
import type { ChatDeletionUndo } from '../../config/chat.config';
import { chatApiError } from '../../core/utils/chatApi.util';
import type { ChatFileChange } from '../../core/utils/chatChanges.util';
import { isChangedRow } from '../../core/utils/chatChanges.util';
import { getFileIcon } from '../../core/utils/getFileIcon.util';
import { useTranslation } from '../../effects/useTranslation.effect';
import { Icon } from '../ui/Icon';
import { AgentDiffView } from './AgentDiffView';

import { CopyFileDetails } from './CopyFileDetails';

export function ChangeCounts({ added, removed, complete = true }: {
  added: number; removed: number; complete?: boolean;
}) {
  const t = useTranslation();
  return complete
    ? <span className="agent-diff-counts" aria-label={`${added} ${t('Added lines')}, ${removed} ${t('Removed lines')}`}><span>+{added}</span><span>−{removed}</span></span>
    : <span className="chat-change-muted">{t('Partial comparison')}</span>;
}

interface Props {
  files: ChatFileChange[];
  undo?: ChatDeletionUndo;
  undoDisabled?: boolean;
  onOpen: () => void;
}

function InlineChange({ operation, path }: { operation: ChatFileChange['operations'][number]; path: string }) {
  const t = useTranslation();
  const parsed = useMemo(() => operation.rows ? {
    rows: operation.rows.flatMap<AgentDiffRow>(row => {
      if (!isChangedRow(row) && row.before && row.after) return [
        { ...row.after, kind: 'context', oldLine: row.before.oldLine },
      ];
      return [...(row.before ? [row.before] : []), ...(row.after ? [row.after] : [])];
    }),
  } : null, [operation.rows]);
  if (parsed?.rows.length === 0) return <p className="chat-change-note">{t('No line changes')}</p>;
  return <AgentDiffView source={operation.activity.preview.diff ?? ''} parsed={parsed} filename={path} />;
}

export function ChatChangesSummary({ files, undo, undoDisabled, onOpen }: Props) {
  const t = useTranslation();
  const previewId = useId();
  const [expanded, setExpanded] = useState(false);
  const [openFiles, setOpenFiles] = useState<ReadonlySet<string>>(() => new Set());
  const [restoring, setRestoring] = useState<string | null>(null);
  const [error, setError] = useState('');
  const locked = useRef(false);
  const remaining = files.length - CHAT_CHANGES_PREVIEW_FILES;
  const visible = expanded ? files : files.slice(0, CHAT_CHANGES_PREVIEW_FILES);

  function toggleFile(path: string) {
    setOpenFiles(current => {
      const next = new Set(current);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }

  async function restore(id: string) {
    if (!undo?.available.has(id) || undoDisabled || locked.current) return;
    locked.current = true;
    setRestoring(id);
    setError('');
    try { await undo.restore(id); }
    catch (value) { setError(chatApiError(value)); }
    finally { locked.current = false; setRestoring(null); }
  }

  return <section className="chat-change-summary" aria-label={t('File changes')}>
    <header>
      <Icon name="file-code" className="chat-change-summary-icon" />
      <strong>{t(files.length === 1 ? 'Changed 1 file' : 'Changed {count} files').replace('{count}', String(files.length))}</strong>
      <button type="button" className="ui-button" onClick={onOpen}>{t('View changes')}</button>
    </header>
    <ul>{visible.map((file, index) => {
      const icon = getFileIcon(file.path);
      const activity = file.operations.at(-1)?.activity;
      const deletion = activity?.preview.name === 'delete_file' ? activity.id : null;
      const restored = deletion && undo?.restored.has(deletion);
      const open = openFiles.has(file.path);
      const filePreviewId = `${previewId}-${index}`;
      return <li key={file.path}>
        <div className="chat-change-file-row">
          <button type="button" className="chat-change-file" aria-expanded={open} aria-controls={filePreviewId}
            onClick={() => toggleFile(file.path)} data-tooltip={file.path}>
            <Icon name={icon} className={icon === 'file' ? undefined : 'file-type-icon'} /><span className="chat-change-path">{file.path}</span>
            <ChangeCounts {...file} /><Icon name="chevron" className="chat-change-file-chevron" />
          </button>
          {restored && <span className="chat-change-muted" role="status">{t('File restored')}</span>}
          {deletion && !restored && undo?.available.has(deletion) && <button type="button" className="chat-change-undo"
            disabled={undoDisabled || !!restoring} aria-label={`${t('Undo')} ${file.path}`} onClick={() => { void restore(deletion); }}>
            {t(restoring === deletion ? 'Restoring…' : 'Undo')}
          </button>}
        </div>
        <div id={filePreviewId} className="chat-change-inline" hidden={!open}>
          {open && file.operations.map(operation => <div key={operation.activity.id} className="chat-change-revision">
            {file.operations.length > 1 && <p className="chat-change-note">{operation.activity.preview.name === 'copy_file' ? AGENT_TOOL_PRESENTATION.copy_file.label : operation.activity.preview.name === 'delete_file' ? AGENT_TOOL_PRESENTATION.delete_file.label : AGENT_TOOL_PRESENTATION.write_file.label}</p>}
            {operation.activity.preview.name === 'copy_file' && <CopyFileDetails activity={operation.activity} />}
            <InlineChange operation={operation} path={file.path} />
          </div>)}
        </div>
      </li>;
    })}</ul>
    {error && <p className="ui-field-error chat-change-error" role="alert">{t(error)}</p>}
    {remaining > 0 && <button type="button" className="chat-change-more" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
      {t(expanded ? 'Show fewer files' : remaining === 1 ? 'Show 1 more file' : 'Show {count} more files').replace('{count}', String(remaining))}
      <Icon name="chevron" />
    </button>}
  </section>;
}
