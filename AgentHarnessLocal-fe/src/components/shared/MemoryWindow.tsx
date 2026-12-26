import type { ReactNode } from 'react';
import type { AgentActivity, ChatPartial } from '../../config/chatApi.config';
import type { ChatSession } from '../../config/chat.config';
import { useTranslation } from '../../effects/useTranslation.effect';
import { Icon } from '../ui/Icon';
import { MemoryCodeView } from './MemoryCodeView';

interface MemorySnapshot {
  step: number;
  output: string;
}

function readSnapshot(activity: AgentActivity): MemorySnapshot | undefined {
  if (activity.preview.name !== 'update_memory' || activity.status !== 'succeeded') return;
  try {
    const data = JSON.parse(activity.output);
    const card = data?.card;
    if (typeof data?.step !== 'number' || !Number.isInteger(data.step) ||
        typeof card?.summary !== 'string' || typeof card.next_action !== 'string' ||
        !Array.isArray(card.refs) || !card.refs.every((id: unknown) => typeof id === 'string')) return;
    return { step: data.step, output: activity.output };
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

function WorkingMemoryCard({ heading, output, latest }: { heading: string; output: string; latest: boolean }) {
  return <details className="memory-window-card" data-latest={latest} open={latest}>
    <summary><Icon name="chevron" /><span>{heading}</span></summary>
    <MemoryCodeView source={output} kind="execution" flow={latest ? 'output' : 'input'} />
  </details>;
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
      {recent.map(([id, { step, output }], index) => (
        <WorkingMemoryCard key={id} heading={`${t('Step')} ${step}`} output={output} latest={index === 0} />
      ))}
    </div>
  </aside>;
}
