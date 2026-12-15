import { useId } from 'react';
import { useTranslation } from '../../effects/useTranslation.effect';
import { useModalDialog } from '../../effects/useModalDialog.effect';

interface Props {
  name: string;
  destination: string;
  onKeepBoth: () => void;
  onSkip: () => void;
  onCancel: () => void;
}

export function FolderPasteConflictDialog({ name, destination, onKeepBoth, onSkip, onCancel }: Props) {
  const t = useTranslation();
  const id = useId();
  const dialog = useModalDialog();
  return <dialog ref={dialog} className="ui-dialog" role="alertdialog" aria-labelledby={id}
    onCancel={event => { event.preventDefault(); onCancel(); }}>
    <header className="ui-dialog-heading"><h2 id={id}>{t('Name already exists')}</h2></header>
    <div className="ui-dialog-body ui-dialog-description">
      <p>{t('An item named {name} already exists in {folder}.').replace('{name}', () => name).replace('{folder}', () => destination)}</p>
    </div>
    <footer className="ui-dialog-footer">
      <button className="ui-button" type="button" onClick={onCancel} data-dialog-initial-focus>{t('Cancel paste')}</button>
      <button className="ui-button" type="button" onClick={onSkip}>{t('Skip')}</button>
      <button className="ui-button ui-button-primary" type="button" onClick={onKeepBoth}>{t('Keep both')}</button>
    </footer>
  </dialog>;
}
