import type { ReactNode } from 'react';
import type { AgentActivity, ChatPartial } from '../../config/chatApi.config';
import type { ChatSession } from '../../config/chat.config';
import { useTranslation } from '../../effects/useTranslation.effect';
import { Icon } from '../ui/Icon';

interface MemoryReference {
  id: string;
  url?: string;
  title?: string;
}

interface MemorySnapshot {
  step: number;
  card: { summary: string; next_action: string; refs: string[] };
  references?: MemoryReference[];
}

function readSnapshot(activity: AgentActivity): MemorySnapshot | undefined {
  if (activity.preview.name !== 'update_memory' || activity.status !== 'succeeded') return;
  try {
    const data: Partial<MemorySnapshot> = JSON.parse(activity.output);
    const card = data?.card;
    if (typeof data?.step !== 'number' || !Number.isInteger(data.step) ||
        typeof card?.summary !== 'string' || typeof card.next_action !== 'string' ||
        !Array.isArray(card.refs) || !card.refs.every(id => typeof id === 'string')) return;
    return { step: data.step, card, references: Array.isArray(data.references) ? data.references : [] };
  } catch {
    // A legacy or incomplete activity may not contain a card.
  }
}

export function MemoryWindowToggle({ isOpen, onToggle }: { isOpen: boolean; onToggle: () => void }) {
  const t = useTranslation();
  const label = isOpen ? t('Close memory window') : t('Open memory window');
  return <button type="button" className="ui-icon-button" onClick={onToggle}
    aria-label={label} aria-expanded={isOpen} aria-controls="memory-window" data-tooltip={label}>
    <Icon name="memory" />
  </button>;
}

interface MemoryWindowProps {
  session?: ChatSession | null;
  partial?: ChatPartial;
  resizeHandle: ReactNode;
  onClose: () => void;
}

export function MemoryWindow({ session, partial, resizeHandle, onClose }: MemoryWindowProps) {
  const t = useTranslation();
  const messages = session?.messages ?? [];
  const activities: AgentActivity[] = [];
  for (const message of messages) {
    if (message.role === 'user') activities.length = 0;
    else if (message.role === 'assistant') activities.push(...(message.activities ?? []));
  }
  if (session && partial?.sessionId === session.id) {
    activities.push(...(partial.activities ?? []));
  }
  const snapshots = new Map<string, MemorySnapshot>();
  for (const activity of activities) {
    const snapshot = readSnapshot(activity);
    if (snapshot) snapshots.set(activity.id, snapshot);
  }
  const recent = [...snapshots].reverse();
  const closeLabel = t('Close memory window');
  return <aside id="memory-window" className="folder-window memory-window" aria-labelledby="memory-window-title">
    {resizeHandle}
    <header className="folder-window-heading">
      <h2 id="memory-window-title"><Icon name="memory" /><span>{t('Working memory')}</span></h2>
      <button type="button" className="ui-icon-button" aria-label={closeLabel} data-tooltip={closeLabel} onClick={onClose}>
        <Icon name="close" />
      </button>
    </header>
    <div className="memory-window-content" tabIndex={0} aria-label={t('Memory cards for the latest turn')}>
      {recent.length === 0 && <div className="folder-empty-state">
        <Icon name="memory" />
        <p>{t('No memory card for this turn yet.')}</p>
      </div>}
      {recent.map(([id, { step, card, references }], index) => (
        <details key={id} className="memory-window-card" open={index === 0}>
          <summary>{t('Step')} {step}</summary>
          <dl>
            <dt>{t('Work completed')}</dt><dd>{card.summary}</dd>
            <dt>{t('Next action')}</dt><dd>{card.next_action}</dd>
            {card.refs.length > 0 && <><dt>{t('Selected references')}</dt>
              <dd><ul>{card.refs.map(ref => {
                const source = references?.find(item => item?.id === ref);
                return <li key={ref}>
                  <code>{ref}</code>{typeof source?.title === 'string' && <> {source.title}</>}
                  {typeof source?.url === 'string' && <small>{source.url}</small>}
                </li>;
              })}</ul></dd>
            </>}
          </dl>
        </details>
      ))}
    </div>
  </aside>;
}
