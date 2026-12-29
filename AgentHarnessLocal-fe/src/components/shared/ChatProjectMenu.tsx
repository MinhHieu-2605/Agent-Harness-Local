import { useId, useRef, useState } from 'react';
import type { CSSProperties, SyntheticEvent } from 'react';
import type { ChatFolder } from '../../config/chat.config';
import { useTranslation } from '../../effects/useTranslation.effect';
import { Icon } from '../ui/Icon';

interface ChatProjectMenuProps {
  projects: readonly ChatFolder[];
  selectedId: string | null;
  disabled?: boolean;
  onSelect: (id: string | null) => void;
  onCreate: () => void;
}

export function ChatProjectMenu({ projects, selectedId, disabled, onSelect, onCreate }: ChatProjectMenuProps) {
  const t = useTranslation();
  const id = useId();
  const anchor = `--chat-project-${id.replace(/[^a-z0-9-]/gi, '')}`;
  const menu = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const selected = projects.find(project => project.id === selectedId);
  const term = query.trim().toLocaleLowerCase();
  const choices = projects.filter(project => project.title.toLocaleLowerCase().includes(term));
  const selectLabel = t('Choose project');
  const searchLabel = t('Search projects');

  function handleToggle(event: SyntheticEvent<HTMLDivElement>) {
    const visible = event.currentTarget.matches(':popover-open');
    setOpen(visible);
    if (visible) search.current?.focus();
    else setQuery('');
  }

  function selectProject(projectId: string | null) {
    menu.current?.hidePopover();
    onSelect(projectId);
  }

  return <>
    <button type="button" className="ui-menu-trigger chat-project-trigger" popoverTarget={id}
      style={{anchorName: anchor} as CSSProperties} disabled={disabled} data-has-project={Boolean(selected)} aria-expanded={open} aria-controls={id}
      aria-label={selected ? `${selectLabel}: ${selected.title}` : selectLabel} data-tooltip={selected?.title ?? selectLabel}>
      <Icon name="folder" /><span>{selected?.title ?? selectLabel}</span>
    </button>
    <div ref={menu} id={id} popover="auto" className="ui-action-menu chat-project-menu"
      style={{positionAnchor: anchor} as CSSProperties} onToggle={handleToggle}>
      <label className="chat-project-search">
        <Icon name="search" />
        <input ref={search} type="search" className="ui-input" placeholder={searchLabel} aria-label={searchLabel}
          value={query} onChange={event => setQuery(event.target.value)}
          onKeyDown={event => {
            if (event.key !== 'ArrowDown') return;
            const first = menu.current?.querySelector<HTMLButtonElement>('.chat-project-options button');
            if (first) { event.preventDefault(); first.focus(); }
          }} />
      </label>
      <div className="chat-project-options">
        {choices.map(project =>
          <button type="button" className="ui-menu-item" key={project.id}
            aria-pressed={project.id === selectedId} onClick={() => selectProject(project.id)}>
            <Icon name="folder" /><span>{project.title}</span>{project.id === selectedId && <Icon name="check" />}
          </button>)}
        {choices.length === 0 && <p role="status">{t(term ? 'No matching projects.' : 'No projects yet')}</p>}
      </div>
      <div className="chat-project-actions">
        <button type="button" className="ui-menu-item" onClick={() => { menu.current?.hidePopover(); onCreate(); }}>
          <Icon name="plus" /><span>{t('New project')}</span>
        </button>
        <button type="button" className="ui-menu-item" aria-pressed={selectedId === null}
          onClick={() => selectProject(null)}>
          <Icon name="close" /><span>{t('Work outside a project')}</span>{selectedId === null && <Icon name="check" />}
        </button>
      </div>
    </div>
  </>;
}
