import { useEffect, useId, useMemo, useRef } from 'react';
import { AGENT_TOOL_PRESENTATION, CHAT_CHANGES_CONTEXT_LINES } from '../../config/agentActivity.config';
import type { AgentDiffRow, ChatChangeRow, ChatChangeSelection } from '../../config/agentActivity.config';
import type { ChatMessage } from '../../config/chat.config';
import type { CodeToken } from '../../config/folder.config';
import { collectChatChanges, isChangedRow, isChatFileChange } from '../../core/utils/chatChanges.util';
import { getFileIcon } from '../../core/utils/getFileIcon.util';
import { highlightAgentDiff } from '../../core/utils/agentDiffHighlight.util';
import { useTranslation } from '../../effects/useTranslation.effect';
import { Icon } from '../ui/Icon';
import { OptionMenu } from '../ui/OptionMenu';
import { ChangeCounts } from './ChatChangesSummary';
import { CodeTokenNode } from './CodeTokenNode';

import { CopyFileDetails } from './CopyFileDetails';

interface Props {
  messages: readonly ChatMessage[];
  selection: ChatChangeSelection;
  restored?: ReadonlySet<string>;
  onSelect: (selection: ChatChangeSelection) => void;
  onClose: () => void;
}

function DiffCell({ line, tokens, kind, number }: {
  line?: AgentDiffRow; tokens?: CodeToken[]; kind: string; number?: number;
}) {
  const t = useTranslation();
  return <div className={`chat-compare-cell chat-compare-cell--${line ? kind : 'empty'}`} aria-hidden={!line || undefined}>
    {line && <><span className="chat-compare-number">{number}</span><code>
      {tokens?.map((token, index) => <CodeTokenNode key={index} token={token} />)}
      {line.noNewline && <span className="agent-diff-no-newline" role="img" aria-label={t('No newline at end of file')} data-tooltip={t('No newline at end of file')} />}
      {line.crlf && <span className="agent-diff-ending">{line.noNewline ? 'CR' : 'CRLF'}</span>}
    </code></>}
  </div>;
}

function Comparison({ rows, path }: { rows: ChatChangeRow[]; path: string }) {
  const t = useTranslation();
  const [before, after] = useMemo(() => (['before', 'after'] as const).map(side => {
    const lines = rows.flatMap(row => row[side] ? [row[side]] : []);
    return new Map(lines.map((line, index) => [line, index]));
  }), [rows]);
  const tokens = useMemo(() => (['before', 'after'] as const).map(side =>
    highlightAgentDiff(rows.flatMap(row => row[side] ? [row[side]] : []), path)), [rows, path]);
  function renderRow(row: ChatChangeRow, index: number) {
    const changed = isChangedRow(row);
    const left = row.before ? before.get(row.before) : undefined;
    const right = row.after ? after.get(row.after) : undefined;
    return <div className="chat-compare-row" key={index}>
      <DiffCell line={row.before} number={row.before?.oldLine} tokens={left === undefined ? undefined : tokens[0][left]} kind={changed ? 'remove' : 'context'} />
      <DiffCell line={row.after} number={row.after?.newLine} tokens={right === undefined ? undefined : tokens[1][right]} kind={changed ? 'add' : 'context'} />
    </div>;
  }
  const sections = [];
  let start = 0;
  while (start < rows.length) {
    if (isChangedRow(rows[start])) {
      sections.push(renderRow(rows[start], start));
      start++;
      continue;
    }
    let end = start + 1;
    while (end < rows.length && !isChangedRow(rows[end])) end++;
    const keepStart = start > 0 ? CHAT_CHANGES_CONTEXT_LINES : 0;
    const keepEnd = end < rows.length ? CHAT_CHANGES_CONTEXT_LINES : 0;
    const hidden = end - start - keepStart - keepEnd;
    if (hidden > 2) {
      sections.push(...rows.slice(start, start + keepStart).map((row, index) => renderRow(row, start + index)));
      sections.push(<details className="chat-compare-context" key={`context-${start}`}>
        <summary>{t('{count} unchanged lines').replace('{count}', String(hidden))}</summary>
        {rows.slice(start + keepStart, end - keepEnd).map((row, index) => renderRow(row, start + keepStart + index))}
      </details>);
      sections.push(...rows.slice(end - keepEnd, end).map((row, index) => renderRow(row, end - keepEnd + index)));
    } else sections.push(...rows.slice(start, end).map((row, index) => renderRow(row, start + index)));
    start = end;
  }
  return <div className="chat-compare agent-syntax" tabIndex={0} aria-label={t('Before and after')}>
    <div className="chat-compare-labels"><span>{t('Before')}</span><span>{t('After')}</span></div>
    {sections}
  </div>;
}

export function ChatChangesPanel({ messages, selection, restored, onSelect, onClose }: Props) {
  const t = useTranslation();
  const turnMenuId = useId();
  const scrollRef = useRef<HTMLDivElement>(null);
  const turns = useMemo(() => messages.filter(message => message.role === 'assistant' && message.activities?.some(isChatFileChange)), [messages]);
  const message = turns.find(turn => turn.id === selection.messageId);
  const files = useMemo(() => collectChatChanges(message?.activities), [message]);
  const totals = files.reduce((sum, file) => ({
    added: sum.added + file.added, removed: sum.removed + file.removed, complete: sum.complete && file.complete,
  }), { added: 0, removed: 0, complete: true });

  useEffect(() => {
    const scroll = scrollRef.current;
    if (!scroll) return;
    const target = Array.from(scroll.querySelectorAll<HTMLElement>('[data-change-path]')).find(node => node.dataset.changePath === selection.path);
    if (target) scroll.scrollTop = target.offsetTop;
    else scroll.scrollTop = 0;
  }, [selection, files]);

  return <aside id="chat-changes-panel" className="chat-changes-panel" aria-label={t('Changes')}>
    <header className="chat-changes-heading">
      <h2><Icon name="file-code" />{t('Changes')}</h2>
      <button type="button" className="ui-icon-button" aria-label={t('Close changes')} data-tooltip={t('Close changes')} onClick={onClose}><Icon name="close" /></button>
    </header>
    <div className="chat-changes-toolbar">
      <div className="chat-changes-scope">
        <OptionMenu id={turnMenuId} label={t('Change turn')} value={message?.id ?? ''} disabled={!turns.length}
          options={turns.length ? turns.map((turn, index) => ({ value: turn.id,
            label: t(index === turns.length - 1 ? 'Latest changes' : 'Change turn {count}').replace('{count}', String(index + 1)),
          })).reverse() : [{ value: '', label: t('No recorded changes') }]}
          onChange={messageId => onSelect({ messageId })} />
        {files.length > 0 && <ChangeCounts {...totals} />}
      </div>
    </div>
    <div ref={scrollRef} className="chat-changes-files">
      {!files.length && <p className="code-view-message">{t('No recorded changes')}</p>}
      {files.map(file => <section key={file.path} className={`chat-changes-file${file.path === selection.path ? ' is-selected' : ''}`} data-change-path={file.path}>
        <h3><Icon name={getFileIcon(file.path)} className={getFileIcon(file.path) === 'file' ? undefined : 'file-type-icon'} /><span data-tooltip={file.path}>{file.path}</span><ChangeCounts {...file} /></h3>
        {file.operations.map(({ activity, rows, coarse }) => <div key={activity.id} className="chat-change-revision">
          {(file.operations.length > 1 || restored?.has(activity.id) || coarse) && <p className="chat-change-note">
            {restored?.has(activity.id) ? t('File restored') : t(activity.preview.name === 'copy_file' ? AGENT_TOOL_PRESENTATION.copy_file.label : activity.preview.name === 'delete_file' ? AGENT_TOOL_PRESENTATION.delete_file.label : AGENT_TOOL_PRESENTATION.write_file.label)}
            {coarse && <> · {t('Partial comparison')}</>}
          </p>}
          {activity.preview.name === 'copy_file' && <CopyFileDetails activity={activity} />}
          {rows?.length ? <Comparison rows={rows} path={file.path} /> : <pre className="agent-activity-source" tabIndex={0}>{rows ? t('No line changes') : activity.preview.diff}</pre>}
        </div>)}
      </section>)}
    </div>
  </aside>;
}
