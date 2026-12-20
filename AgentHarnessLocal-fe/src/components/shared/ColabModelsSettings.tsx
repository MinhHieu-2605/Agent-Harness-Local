// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Bảng chỉ hiển thị trạng thái và phát sự kiện ===
import { needsUpdate, saveColabModels, useColabModels, savedSelection, saveSelection } from '../../core/services/colabModels.service';
import { ColabModelDialog } from './ColabModelDialog';
import { ConfirmDeleteDialog } from '../ui/ConfirmDeleteDialog';
import { useEffect, useRef, useState } from 'react';
import type { ColabMcpStatus, ColabModel } from '../../config/colab.config';
import { useTranslation } from '../../effects/useTranslation.effect';
import '../../styles/colab-models.css';
import { Icon } from '../ui/Icon';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Dữ liệu kết nối nhận qua props ===
export interface ColabModelsSettingsProps {
  status: ColabMcpStatus;
  operation: 'connect' | 'check' | 'load' | null;
  error: string;
  onAction: (action: 'connect' | 'check' | 'load', models?: ColabModel[]) => Promise<void>;
  focusConnection?: boolean;
}

export function ColabModelsSettings({ status, operation, error, onAction, focusConnection = false }: ColabModelsSettingsProps) {
  const t = useTranslation();
  const models = useColabModels();
  const [selected, setSelected] = useState(() => savedSelection(models));
  const [dialog, setDialog] = useState<{kind:'edit'; model?:ColabModel} | {kind:'delete'; model:ColabModel} | null>(null);
  const [saveError, setSaveError] = useState('');
  const chosen = models.filter(m => selected.includes(m.id));
  const [syncError, setSyncError] = useState('');
  const revision = useRef(0);
  function select(next: string[], catalog = models) {
    setSelected(next);
    saveSelection(next);
    setSyncError('');
    const current = ++revision.current;
    if (status.phase !== 'connected') return;
    const entries = catalog.filter(m => next.includes(m.id));
    void window.desktop?.checkColabModel?.(entries, true).catch(() => {
      if (current === revision.current) setSyncError('Could not update the model selection cell.');
    });
  }
  function toggle(id: string) {
    select(selected.includes(id) ? selected.filter(value => value !== id) : [...selected, id]);
  }
  function close() { setDialog(null); setSaveError(''); }
  function persist(model: ColabModel, remove = false) {
    const others = models.filter(m => m.id !== model.id);
    try {
      const updated = remove ? others : [...others, model];
      saveColabModels(updated);
      const ids = remove ? selected.filter(id => id !== model.id)
        : models.some(m => m.id === model.id) ? selected : [...selected, model.id];
      select(ids, updated);
      close();
    } catch { setSaveError('Could not save Colab model settings.'); }
  }
  const section = useRef<HTMLElement>(null);
  const actionButton = useRef<HTMLButtonElement>(null);
  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Chọn một thao tác theo trạng thái runtime ===
  const connected = status.phase === 'connected';
  const update = needsUpdate(chosen, status);
  const action = !connected ? 'connect' : update ? 'load' : 'check';
  const actionLabel = !connected ? (focusConnection ? 'Reconnect' : 'Connect')
    : !status.loadedModels?.length ? 'Connect' : update ? 'Update' : 'Check';
  const pending = status.phase === 'starting' || status.phase === 'waiting';
  const busy = operation !== null || pending || status.model === 'checking';
  const checking = operation === 'check' || status.model === 'checking';
  const loading = operation === 'load';
  const connecting = pending || operation === 'connect';
  const failed = !busy && (status.phase === 'error' || !!status.error ||
    (!connected && !!error) || (connected && (status.model === 'error' ||
      status.model === 'timeout' || status.notebook === 'error')));
  const warning = syncError || error || status.error || (!busy && connected && (
    status.model === 'timeout' ? 'The model request exceeded the configured wait time.'
    : status.model === 'error' ? 'Could not run the model in the Colab notebook.'
    : status.notebook === 'error' ? 'Could not send the notebook cells. Open Colab again to retry.' : ''));

  useEffect(() => {
    if (!focusConnection) return;
    section.current?.scrollIntoView({ block: 'nearest' });
    if (actionButton.current?.disabled) section.current?.focus({ preventScroll: true });
    else actionButton.current?.focus({ preventScroll: true });
  }, [focusConnection]);

  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Phát thao tác đã chọn cho trang ===
  function handleAction() {
    revision.current++;
    setSyncError('');
    void onAction(syncError && connected ? 'load' : action, chosen);
  }

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Tách kết nối, lựa chọn và trạng thái GPU ===
  return <section ref={section} className="models-section colab-models" aria-labelledby="colab-models-title" tabIndex={focusConnection ? -1 : undefined}>
    <div className="colab-models-header">
      <h2 id="colab-models-title"><Icon name="colab" />Google Colab</h2>
      <button type="button" className="ui-button" disabled={busy || models.length >= 64}
        onClick={() => setDialog({kind:'edit'})}><Icon name="plus"/>{t('Add model')}</button>
    </div>
    <div className="models-section-frame">
      <div className="models-table-scroll">
        <table className="models-table colab-models-table" aria-labelledby="colab-models-title">
          <thead><tr>
            <th scope="col">{t('Model')}</th>
            <th scope="col">{t('Check connection')}</th>
            <th scope="col">{t('Status')}</th>
          </tr></thead>
          <tbody>
            {models.map((model, index) => {
              const ready = connected && status.loadedModels?.includes(model.repo);
              const missing = connected && !busy && !ready && status.appliedModels?.some(m => m.repo === model.repo);
              const state = syncError || failed || missing ? 'error' : ready ? 'connected' : 'disconnected';
              return <tr key={model.id}>
                <td>
                  <div className="colab-model-name">
                  <label className="model-capability" data-tooltip={model.repo}>
                    <input type="checkbox" className="ui-checkbox" disabled={busy}
                      checked={selected.includes(model.id)} onChange={() => toggle(model.id)} />
                    <span>{model.name.replace(/ · Colab GPU$/, '')}</span>
                  </label>
                  {model.id.startsWith('apex-colab-user-') && <div className="model-row-actions">
                    <button type="button" className="ui-icon-button" disabled={busy} aria-label={t('Edit model')+' '+model.name}
                      onClick={() => setDialog({kind:'edit',model})}><Icon name="edit"/></button>
                    <button type="button" className="ui-icon-button model-delete" disabled={busy} aria-label={t('Delete model')+' '+model.name}
                      onClick={() => setDialog({kind:'delete',model})}><Icon name="trash"/></button>
                  </div>}
                  </div>
                </td>
                {index === 0 && <td rowSpan={models.length} className="colab-model-actions">
                  <button ref={actionButton} type="button" className="ui-button"
                    disabled={busy || !chosen.length || (connected && status.notebook === 'loading')} onClick={handleAction}>
                    {action === 'check' && <Icon name="refresh" />}
                    <span>{t(loading ? 'Loading models…' : connecting ? 'Connecting to Colab…' : checking ? 'Checking' : actionLabel)}</span>
                  </button>
                </td>}
                <td>
                  <span className="colab-model-status" role="status" data-state={state}
                    data-tooltip={warning ? t(warning) : undefined}>
                    {t(state === 'error' ? 'Connection error' : ready ? 'Connected' : 'Not connected')}
                  </span>
                </td>
              </tr>;
            })}
          </tbody>
        </table>
      </div>
    </div>
    {dialog?.kind === 'edit' && <ColabModelDialog initial={dialog.model} models={models}
      onSave={model => persist(model)} error={saveError} onClose={close}/>}
    {dialog?.kind === 'delete' && <ConfirmDeleteDialog title="Delete model?" name={dialog.model.name}
      description="Remove this model from Apex. Update the connection to free GPU memory."
      confirmLabel="Delete" onConfirm={() => persist(dialog.model,true)} error={saveError} onClose={close}/>}
  </section>;
}
