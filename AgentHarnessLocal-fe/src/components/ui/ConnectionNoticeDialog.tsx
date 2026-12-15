// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Hộp thông báo có hành động cho kết nối ===
import { useId } from 'react';
import { useModalDialog } from '../../effects/useModalDialog.effect';
import { useTranslation } from '../../effects/useTranslation.effect';

interface Props {
  title: string;
  message: string;
  onLater: () => void;
  onReconnect: () => void;
}

export function ConnectionNoticeDialog({title, message, onLater, onReconnect}: Props) {
  const dialog = useModalDialog();
  const id = useId();
  const t = useTranslation();

  return <dialog ref={dialog} className="ui-dialog" role="alertdialog"
    aria-labelledby={`${id}-title`} aria-describedby={`${id}-message`}
    onCancel={event => { event.preventDefault(); onLater(); }}>
    <header className="ui-dialog-heading"><h2 id={`${id}-title`}>{t(title)}</h2></header>
    <p className="ui-dialog-body ui-dialog-description" id={`${id}-message`}>{t(message)}</p>
    <footer className="ui-dialog-footer">
      <button type="button" className="ui-button" data-dialog-initial-focus onClick={onLater}>{t('Later')}</button>
      <button type="button" className="ui-button ui-button-primary" onClick={onReconnect}>{t('Reconnect')}</button>
    </footer>
  </dialog>;
}
