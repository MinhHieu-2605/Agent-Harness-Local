import {useId, useRef, useState, type ReactNode} from 'react';
import {executionJournalCards, filterExecutionLogs, filterSavedMemory, type MemoryFilterMode, type MemoryKind, type MemoryWindowData} from '../../core/utils/memoryWindow.util';
import {useTranslation} from '../../effects/useTranslation.effect';
import {Icon} from '../ui/Icon';
import {MemoryCardCopyButton} from './MemoryCardCopyButton';
import {MemoryCodeView} from './MemoryCodeView';
import {MemoryStoreView} from './MemoryStoreView';

const MEMORY_ICON = {store: 'memory', execution: 'execution-memory'} as const;
const MEMORY_TITLE = {store: 'Memory store', execution: 'Execution memory'} as const;

export function MemoryWindowToggle({kind, isOpen, onToggle}: {kind: MemoryKind; isOpen: boolean; onToggle: () => void}) {
  const t = useTranslation();
  const label = t(MEMORY_TITLE[kind]);
  return <button type="button" className="ui-icon-button" onClick={onToggle}
    aria-label={label} aria-expanded={isOpen} aria-controls={isOpen ? "memory-window" : undefined} data-tooltip={label}>
    <Icon name={MEMORY_ICON[kind]} />
  </button>;
}

interface Props {
  data?: MemoryWindowData;
  detached?: boolean;
  resizeHandle?: ReactNode;
  onClose?: () => void;
  onExpand?: () => void;
  error?: string;
}

export function MemoryWindow({data, detached, resizeHandle, onClose, onExpand, error}: Props) {
  const t = useTranslation();
  const id = useId();
  const kind = data?.kind ?? 'execution';
  const defaultMode = kind === 'store' ? 'all' : 'recent';
  const [mode, setMode] = useState<MemoryFilterMode>(defaultMode);
  const [filter, setFilter] = useState('');
  const [filterOpen, setFilterOpen] = useState(false);
  const filterButton = useRef<HTMLButtonElement>(null);
  const filterPopover = useRef<HTMLDivElement>(null);
  const filterInput = useRef<HTMLInputElement>(null);
  const query = filter.trim().toLocaleLowerCase();
  const title = t(MEMORY_TITLE[kind]);
  const logs = executionJournalCards(filterExecutionLogs(data, mode));
  const cards = filterSavedMemory(data?.store ?? [], data?.readsByCard ?? {}, mode);
  const filtered = Boolean(query) || mode !== defaultMode;
  const modes = [
    {id: 'all', label: 'All memory entries'},
    {id: 'recent', label: 'Recent memory entries'},
    {id: 'most', label: kind === 'store' ? 'Most read memory cards' : 'Turn with most memory logs'},
  ] as const;
  const visibleLogs = query ? logs.filter(log => log.output.toLocaleLowerCase().includes(query)) : logs;
  const closeLabel = t('Close memory window');
  const expandLabel = t('Open memory in separate window');
  const filterLabel = t('Filter memory');
  const clearLabel = t('Clear memory filter');

  function positionFilter() {
    const bounds = filterButton.current?.getBoundingClientRect();
    if (!bounds) return;
    filterPopover.current?.style.setProperty('--memory-filter-top', `${bounds.bottom}px`);
    filterPopover.current?.style.setProperty('--memory-filter-right', `${document.documentElement.clientWidth - bounds.right}px`);
  }

  function closeFilter() {
    filterPopover.current?.hidePopover();
    filterButton.current?.focus();
  }
  return <aside id="memory-window" className={detached ? 'memory-window memory-window-detached' : 'folder-window memory-window'}
    aria-labelledby={`${id}-title`}>
    {resizeHandle}
    <header className="folder-window-heading">
      <h2 id={`${id}-title`}>{kind === 'store' && <Icon name={MEMORY_ICON.store} />}<span>{title}{detached && data?.title && ` · ${data.title}`}</span></h2>
      <div className="folder-window-actions">
        <button ref={filterButton} type="button" className="ui-icon-button memory-filter-button"
          aria-label={filtered ? t('Memory filter active') : filterLabel} data-tooltip={filterLabel}
          aria-expanded={filterOpen} aria-controls={`${id}-filter`} popoverTarget={`${id}-filter`}
          data-filtered={filtered} onClick={positionFilter}>
          <Icon name="sort" />
        </button>
        <div id={`${id}-filter`} className="ui-action-menu memory-filter-popover" popover="auto" ref={filterPopover}
          onToggle={event => {
            const open = event.currentTarget.matches(':popover-open');
            setFilterOpen(open);
            if (open) filterInput.current?.focus();
          }}
          onKeyDown={event => {
            if (event.key === 'Escape' || event.key === 'Enter' && event.target === filterInput.current) {
              event.preventDefault();
              closeFilter();
            }
          }}>
          <fieldset className="memory-filter-modes" aria-label={t('Memory filter mode')}>
            {modes.map(({id: value, label}) => <label key={value} className="ui-menu-item">
              <input type="radio" name={`${id}-mode`} value={value} checked={mode === value} onChange={() => setMode(value)} />
              <span>{t(label)}</span>
            </label>)}
          </fieldset>
          <div className="memory-filter-controls">
            <input className="ui-input" type="text" aria-label={filterLabel} placeholder={filterLabel}
              ref={filterInput} value={filter} onChange={event => setFilter(event.target.value)} />
            {filter && <button type="button" className="ui-icon-button" aria-label={clearLabel} data-tooltip={clearLabel}
              onClick={() => {setFilter('');filterInput.current?.focus();}}>
              <Icon name="close" />
            </button>}
          </div>
        </div>
        {onExpand && <button type="button" className="ui-icon-button" aria-label={expandLabel} data-tooltip={expandLabel} onClick={onExpand}>
          <Icon name="open-window" />
        </button>}
        {onClose && <button type="button" className="ui-icon-button" aria-label={closeLabel} data-tooltip={closeLabel} onClick={onClose}>
          <Icon name="close" />
        </button>}
      </div>
    </header>
    {error && <p className="folder-window-error" role="alert">{t(error)}</p>}
    {!data && !error && <p className="code-view-message" role="status">{t('Loading memory…')}</p>}
    {data && <div className="memory-window-content" aria-label={title} tabIndex={0}>
      {kind === 'store' ? <MemoryStoreView key={data.sessionId} cards={cards} query={query} /> :
        visibleLogs.length ? visibleLogs.map(({id, output, flow}) => <div className="memory-window-card memory-execution-log memory-panel-card"
          data-memory-kind="execution" data-memory-flow={flow} key={id}>
          <div className="memory-execution-toolbar"><MemoryCardCopyButton source={output} /></div>
          <MemoryCodeView source={output} kind="execution" format="raw" flow={flow} />
        </div>) : <div className="folder-empty-state">
          <Icon name={query ? 'search' : MEMORY_ICON.execution} />
          <p>{t(query ? 'No matching memory entries.' : (mode === 'recent' ? 'No memory card for this turn yet.' : 'No execution memory logs in this chat yet.'))}</p>
        </div>}
    </div>}
  </aside>;
}
