import {useContext, useState, type ReactNode} from 'react';
import {messageTime} from '../../core/utils/messageTime.util';
import type {SavedMemoryCard} from '../../core/utils/memoryWindow.util';
import {UiLanguageContext, useTranslation} from '../../effects/useTranslation.effect';
import {Icon} from '../ui/Icon';
import {MemoryCardCopyButton} from './MemoryCardCopyButton';
import {MemoryCodeView} from './MemoryCodeView';

function StoreDetails({label, children}: {label: ReactNode; children: ReactNode}) {
  const [open, setOpen] = useState(false);
  return <details className="memory-window-card memory-store-card" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary><Icon name="chevron" /><span className="memory-store-label">{label}</span></summary>
    {open && children}
  </details>;
}

function StoredTools({label, activities}: {label: string; activities: SavedMemoryCard['reads']}) {
  if (!activities.length) return null;
  return <StoreDetails label={`${label} (${activities.length})`}>
    <div className="memory-store-items">
      {activities.map(({id, name, target, status, output, error}) =>
        <StoreDetails key={id} label={target ? `${name} · ${target}` : name}>
          <div className="memory-store-result">
            <span>{status}</span>
            {output && <pre className="agent-activity-source" tabIndex={0}>{output}</pre>}
            {error && <pre className="agent-activity-source ui-text-danger" tabIndex={0}>{error}</pre>}
          </div>
        </StoreDetails>)}
    </div>
  </StoreDetails>;
}

export function MemoryStoreView({cards, query}: {cards: SavedMemoryCard[]; query: string}) {
  const language = useContext(UiLanguageContext);
  const t = useTranslation();
  const visible = query ? cards.filter(card =>
    [card.title, card.request, card.answer, card.output, ...card.reads.flatMap(tool => [tool.name, tool.target]),
      ...card.executions.flatMap(tool => [tool.name, tool.target])]
      .some(value => value?.toLocaleLowerCase().includes(query))) : cards;
  if (!visible.length) return <div className="folder-empty-state">
    <Icon name={query && cards.length ? 'search' : 'memory'} />
    <p>{t(query && cards.length ? 'No matching memory entries.' : 'No saved memory cards in this chat yet.')}</p>
  </div>;

  return visible.map(({id, createdAt, title, reads, executions, output}) => {
    const time = messageTime(createdAt, language);
    return <div className="memory-store-entry memory-panel-card" data-memory-kind="store" data-memory-flow="output" key={id}>
      <header className="memory-store-header">
        <span className="memory-store-label">
          <span className="memory-store-title">{title}</span>
          {time && <time dateTime={time.iso}>{time.full}</time>}
        </span>
        <MemoryCardCopyButton source={output} />
      </header>
      <MemoryCodeView source={output} kind="store" flow="output" />
      {(reads.length > 0 || executions.length > 0) && <div className="memory-store-items">
        <StoredTools label={t('Reads')} activities={reads} />
        <StoredTools label={t('Executions')} activities={executions} />
      </div>}
    </div>;
  });
}
