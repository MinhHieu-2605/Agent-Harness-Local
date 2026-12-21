import { useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { ChatModel } from '../../config/chat.config';
import { COLAB_STATUS_INTERVAL_MS, isColabModel } from '../../config/colab.config';
import type { ColabMcpStatus } from '../../config/colab.config';
import { useColabModels } from '../../core/services/colabModels.service';
import { useActionMenuKeyboard } from '../../effects/useActionMenuKeyboard.effect';
import { useTranslation } from '../../effects/useTranslation.effect';
import { ConnectionNoticeDialog } from '../ui/ConnectionNoticeDialog';
import { Icon } from '../ui/Icon';

interface Props {
  models: readonly ChatModel[];
  value: string | null;
  onChange: (id: string) => void;
  onManageModels?: () => void;
  onReconnectColab?: () => void;
  hideManageModels?: boolean;
  disabled?: boolean;
}

export function ChatModelMenu({models, value, onChange, onManageModels, onReconnectColab, hideManageModels = false, disabled = false}: Props) {
  const id = useId();
  const menu = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<ColabMcpStatus>();
  const [showConnection, setShowConnection] = useState(false);
  const t = useTranslation();
  const anchor = `--model-${id.replace(/[^a-zA-Z0-9-]/g, '')}`;
  const selected = models.find(model => model.id === value);
  const colabModels = useColabModels();
  const hasColab = models.some(model => isColabModel(model.id));

  useActionMenuKeyboard(menu, trigger, open);
  useEffect(() => {
    if (!open || !hasColab || !window.desktop?.colabStatus) return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;

    async function refreshStatus() {
      const next = await window.desktop?.colabStatus?.().catch(() => undefined);
      if (!disposed) {
        setStatus(next);
        timer = setTimeout(refreshStatus, COLAB_STATUS_INTERVAL_MS);
      }
    }
    void refreshStatus();
    return () => {
      disposed = true;
      clearTimeout(timer);
    };
  }, [open, hasColab]);

  function choose(modelId: string, requiresConnection: boolean) {
    menu.current?.hidePopover();
    trigger.current?.focus();
    if (requiresConnection) setShowConnection(true);
    else onChange(modelId);
  }

  return <>
    <button type="button" ref={trigger} className="chat-model-menu-trigger" disabled={disabled}
      aria-label={t('Model')} aria-haspopup="menu" aria-expanded={open} aria-controls={id} popoverTarget={id}
      data-tooltip={selected?.name ?? t('No model configured')} style={{anchorName: anchor} as CSSProperties}>
      <Icon name={isColabModel(selected?.id) ? 'colab' : 'chip'}/>
      <span>{selected?.name ?? t('Select model')}</span>
    </button>
    <div ref={menu} id={id} popover="auto" role="menu" aria-label={t('Model')} className="ui-action-menu chat-model-menu"
      onToggle={event => setOpen(event.currentTarget.matches(':popover-open'))} style={{positionAnchor: anchor} as CSSProperties}>
      {models.map(model => {
        const isColab = isColabModel(model.id);
        let reason = model.unavailableReason;
        if (isColab && !reason) {
          const colab = colabModels.find(item => item.id === model.id);
          if (status && status.phase !== 'connected') reason = 'Not connected';
          else if (status ? !colab || !status.loadedModels?.includes(colab.repo) : onReconnectColab) reason = 'Not ready';
        }
        const requiresConnection = Boolean(reason && isColab && onReconnectColab);
        return <button type="button" role="menuitemradio" aria-checked={model.id === value} key={model.id}
          className="ui-menu-item" data-reconnect={requiresConnection || undefined}
          aria-haspopup={requiresConnection ? 'dialog' : undefined}
          disabled={Boolean(reason && !requiresConnection)} onClick={() => choose(model.id, requiresConnection)}>
          <Icon name={isColab ? 'colab' : 'chip'}/>
          <span>{model.name}{(reason || model.provider) &&
            <small className="chat-model-provider">{reason ? t(reason) : model.provider}</small>}
          </span>
          {model.id === value && <Icon name="check"/>}
        </button>;
      })}
      {!hideManageModels && <button type="button" role="menuitem" className="ui-menu-item model-menu-settings"
        onClick={() => { menu.current?.hidePopover(); onManageModels?.(); }}>
        <Icon name="plus"/><span>{t('Add model')}</span>
      </button>}
    </div>
    {showConnection && onReconnectColab && <ConnectionNoticeDialog title="Google Colab"
      message="Connect a Colab notebook in Settings → Models."
      onLater={() => setShowConnection(false)}
      onReconnect={() => { setShowConnection(false); onReconnectColab(); }}/>}
  </>;
}
