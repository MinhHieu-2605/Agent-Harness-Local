// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Hộp thoại kết nối của màn SSH ===
import { useId, useState } from 'react';
import type { FormEvent, SyntheticEvent } from 'react';
import { SSH_DEFAULT_PORT, SSH_MAX_PORT, SSH_NAME_MAX_LENGTH } from '../../config/terminal.config';
import type { SshConnection } from '../../config/terminal.config';
import { useModalDialog } from '../../effects/useModalDialog.effect';
import { useTranslation } from '../../effects/useTranslation.effect';
import { Icon } from '../ui/Icon';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Callback tạo phiên SSH ===
interface SshDialogProps {
  onConnect: (connection: SshConnection) => Promise<void>;
  onClose: () => void;
}

export function SshDialog({ onConnect, onClose }: SshDialogProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Dữ liệu kết nối chỉ tồn tại trong form ===
  const t = useTranslation();
  const titleId = useId();
  const dialogRef = useModalDialog();
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Gửi kết nối sau khi người dùng xác nhận ===
  function cancel(event: SyntheticEvent<HTMLDialogElement>) {
    event.preventDefault();
    if (!connecting) onClose();
  }

  function revealInvalidPort(event: FormEvent<HTMLInputElement>) {
    const options = event.currentTarget.closest('details');
    if (options) options.open = true;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (connecting) return;
    const fields = new FormData(event.currentTarget);
    setConnecting(true);
    setError(null);
    try {
      await onConnect({
        name: String(fields.get('name')).trim(),
        host: String(fields.get('host')).trim(),
        username: String(fields.get('username')).trim(),
        port: Number(fields.get('port') || SSH_DEFAULT_PORT),
      });
      onClose();
    } catch (failure) {
      setError(String(failure));
      setConnecting(false);
    }
  }

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Dùng form và token chung của app ===
  return <dialog ref={dialogRef} className="ui-dialog" aria-labelledby={titleId} onCancel={cancel}>
    <form onSubmit={submit}>
      <header className="ui-dialog-heading"><h2 id={titleId}>{t('SSH connection')}</h2></header>
      <div className="ui-dialog-body ssh-dialog-fields">
        <label className="ui-field"><span>{t('Display name')}</span>
          <input className="ui-input" name="name" maxLength={SSH_NAME_MAX_LENGTH} />
        </label>
        <label className="ui-field"><span>{t('IP address or hostname')}</span>
          <input className="ui-input" name="host" placeholder="192.168.1.10" autoCapitalize="none" spellCheck={false} maxLength={253} required autoFocus />
        </label>
        <label className="ui-field"><span>{t('SSH username')}</span>
          <input className="ui-input" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={64} required />
        </label>
        <p className="ssh-dialog-hint">{t('Enter your password when prompted.')}</p>
        <details className="ssh-dialog-options">
          <summary><Icon name="settings" /><span>{t('Connection options')}</span><Icon name="chevron" className="ssh-options-chevron" /></summary>
          <label className="ui-field"><span>{t('SSH port')} · {t('Default')}: {SSH_DEFAULT_PORT}</span>
            <input className="ui-input" name="port" type="number" inputMode="numeric" defaultValue={SSH_DEFAULT_PORT}
              min={1} max={SSH_MAX_PORT} step={1} onInvalid={revealInvalidPort} />
          </label>
        </details>
        {error && <p className="ui-field-error" role="alert">{t(error)}</p>}
      </div>
      <footer className="ui-dialog-footer">
        <button className="ui-button" type="button" disabled={connecting} onClick={onClose}>{t('Cancel')}</button>
        <button className="ui-button ui-button-primary" type="submit" disabled={connecting}>{t('Connect SSH')}</button>
      </footer>
    </form>
  </dialog>;
}
