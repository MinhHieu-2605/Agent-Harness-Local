// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Bảng chỉ hiển thị trạng thái và phát sự kiện ===
import { COLAB_GPU_MODEL } from '../../config/colab.config';
import { useEffect, useRef } from 'react';
import type { ColabMcpStatus } from '../../config/colab.config';
import { useTranslation } from '../../effects/useTranslation.effect';
import { Icon } from '../ui/Icon';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Dữ liệu kết nối nhận qua props ===
export interface ColabModelsSettingsProps {
  status: ColabMcpStatus;
  operation: 'connect' | 'check' | null;
  error: string;
  onAction: (action: 'connect' | 'check') => Promise<void>;
  focusConnection?: boolean;
}

export function ColabModelsSettings({ status, operation, error, onAction, focusConnection = false }: ColabModelsSettingsProps) {
  const t = useTranslation();
  const section = useRef<HTMLElement>(null);
  const actionButton = useRef<HTMLButtonElement>(null);
  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Chọn một thao tác theo trạng thái runtime ===
  const connected = status.phase === 'connected';
  const action = connected ? 'check' : 'connect';
  const actionLabel = connected ? 'Check' : focusConnection ? 'Reconnect' : 'Connect';
  const pending = status.phase === 'starting' || status.phase === 'waiting';
  const busy = operation !== null || pending || status.model === 'checking';
  const ready = connected && status.model === 'ready' && !operation && !error && !status.error;
  const failed = status.phase === 'error' || (status.model === 'error' || status.model === 'timeout');
  const label = status.error ?? (pending || operation === 'connect' ? 'Connecting to Colab…'
    : !connected ? 'Not ready'
    : operation === 'check' || status.model === 'checking' ? 'Checking'
    : ready ? 'Ready on Colab GPU'
    : status.model === 'needsModel' ? 'Run the model loading cell on a Colab GPU first.'
    : status.model === 'timeout' ? 'The model request exceeded the configured wait time.'
    : failed ? 'Could not run the model in the Colab notebook.'
    : 'Not ready');
  const statusText = t(error || label);

  useEffect(() => {
    if (!focusConnection) return;
    section.current?.scrollIntoView({ block: 'nearest' });
    if (actionButton.current?.disabled) section.current?.focus({ preventScroll: true });
    else actionButton.current?.focus({ preventScroll: true });
  }, [focusConnection]);

  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Phát thao tác đã chọn cho trang ===
  function handleAction() { void onAction(action); }

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Giữ một nút trong cột Thao tác ===
  return <section ref={section} className="models-section" aria-labelledby="colab-models-title" tabIndex={focusConnection ? -1 : undefined}>
    <h2 className="colab-models-title" id="colab-models-title"><Icon name="colab" />Google Colab</h2>
    <div className="models-section-frame models-table-scroll">
      <table className="models-table colab-models-table" aria-labelledby="colab-models-title">
        <colgroup><col className="colab-model-name-column" /><col /><col className="colab-model-actions-column" /></colgroup>
        <thead><tr><th>{t('Model')}</th><th>{t('Connection status')}</th><th>{t('Actions')}</th></tr></thead>
        <tbody><tr>
          <td><strong>{COLAB_GPU_MODEL.name}</strong></td>
          <td><span className="colab-model-status" data-state={ready ? 'ready' : failed || error ? 'error' : 'idle'} role="status">
            {ready && <Icon name="check" />}
            {(failed || error) && <Icon name="close" />}
            <span className="colab-model-status-label" data-tooltip={statusText}>{statusText}</span>
          </span></td>
          <td><div className="model-row-actions colab-model-actions">
            <button ref={actionButton} type="button" className="ui-button" disabled={busy || (connected && status.notebook === 'loading')} onClick={handleAction}>
              {!connected && <Icon name="refresh" />}
              <span>{t(actionLabel)}</span>
            </button>
          </div></td>
        </tr></tbody>
      </table>
    </div>
  </section>;
}
