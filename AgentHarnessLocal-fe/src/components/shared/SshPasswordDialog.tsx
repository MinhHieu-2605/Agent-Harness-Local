// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Hộp thoại xác thực chỉ nhận callback ===
import { useId, useRef, useState } from 'react';
import type { FormEvent, SyntheticEvent } from 'react';
import { SSH_PASSWORD_MAX_LENGTH } from '../../config/terminal.config';
import type { SshServer, TerminalController } from '../../config/terminal.config';
import { useModalDialog } from '../../effects/useModalDialog.effect';
import { useTranslation } from '../../effects/useTranslation.effect';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Gắn với một lần hỏi xác thực ===
interface Props {
  id: string;
  server: SshServer;
  prompt: number;
  respond: TerminalController['respondSshPassword'];
}

export function SshPasswordDialog({ id, server, prompt, respond }: Props) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Mật khẩu chỉ có trong input, không đưa vào state ===
  const t = useTranslation();
  const title = useId();
  const dialog = useModalDialog();
  const field = useRef<HTMLInputElement>(null);
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Xóa giá trị input ngay khi gửi ===
  async function complete(password: string | null) {
    if (busy.current) return;
    busy.current = true;
    if (field.current) field.current.value = '';
    setPending(true);
    setError(null);
    try {
      await respond(id, prompt, password);
    } catch (failure) {
      busy.current = false;
      setError(String(failure));
      setPending(false);
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void complete(field.current?.value ?? '');
  }
  function cancel() { void complete(null); }
  function onCancel(event: SyntheticEvent<HTMLDialogElement>) { event.preventDefault(); cancel(); }

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Nhập mật khẩu vào đúng máy đang hỏi ===
  return <dialog ref={dialog} className="ui-dialog" aria-labelledby={title} onCancel={onCancel}>
    <form onSubmit={submit} autoComplete="off">
      <header className="ui-dialog-heading"><h2 id={title}>{t('Enter SSH password')}</h2></header>
      <div className="ui-dialog-body ssh-dialog-fields">
        <p className="ssh-dialog-hint">{server.username}@{server.host}</p>
        <label className="ui-field"><span>{t('SSH password')}</span>
          <input ref={field} className="ui-input" type="password" autoComplete="off"
            disabled={pending} maxLength={SSH_PASSWORD_MAX_LENGTH} autoFocus />
        </label>
        {error && <p className="ui-field-error" role="alert">{t(error)}</p>}
      </div>
      <footer className="ui-dialog-footer">
        <button className="ui-button" type="button" disabled={pending} onClick={cancel}>{t('Cancel')}</button>
        <button className="ui-button ui-button-primary" type="submit" disabled={pending}>{t('Connect SSH')}</button>
      </footer>
    </form>
  </dialog>;
}
