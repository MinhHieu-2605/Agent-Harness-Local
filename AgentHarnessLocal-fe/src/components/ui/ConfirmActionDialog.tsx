import {useId, type ReactNode} from 'react';
import {useModalDialog} from '../../effects/useModalDialog.effect';
import {useTranslation} from '../../effects/useTranslation.effect';

interface Props {
  heading: string;
  confirmLabel: string;
  children: ReactNode;
  onClose: () => void;
  onConfirm: () => void;
}

export function ConfirmActionDialog({heading, confirmLabel, children, onClose, onConfirm}: Props) {
  const titleId = useId();
  const descriptionId = useId();
  const dialogRef = useModalDialog();
  const t = useTranslation();

  return (
    <dialog ref={dialogRef} className="ui-dialog ui-confirm-dialog"
      aria-labelledby={titleId} aria-describedby={descriptionId}
      onCancel={event => {
        event.preventDefault();
        onClose();
      }}>
      <header className="ui-dialog-heading">
        <h2 id={titleId}>{t(heading)}</h2>
      </header>
      <div className="ui-dialog-body ui-dialog-description" id={descriptionId}>
        {children}
      </div>
      <footer className="ui-dialog-footer">
        <button type="button" className="ui-button" data-dialog-initial-focus onClick={onClose}>
          {t('Cancel')}
        </button>
        <button type="button" className="ui-button ui-button-primary" onClick={onConfirm}>
          {t(confirmLabel)}
        </button>
      </footer>
    </dialog>
  );
}
