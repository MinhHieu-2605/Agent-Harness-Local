import {useTranslation} from '../../effects/useTranslation.effect';
import {ConfirmActionDialog} from '../ui/ConfirmActionDialog';

interface Props {
  group: string;
  variant?: string;
  fields: readonly string[];
  hasDraft: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export function RestoreColorsDialog({group, variant, fields, hasDraft, onClose, onConfirm}: Props) {
  const t = useTranslation();
  const groupName = variant ? [t(group), t(variant)].join(' · ') : t(group);
  return (
    <ConfirmActionDialog heading="Restore default colors?" confirmLabel="Restore colors"
      onClose={onClose} onConfirm={onConfirm}>
      <p>{t('Restore defaults for {group}.').replace('{group}', () => groupName)}</p>
      <p className="ui-confirm-details">{fields.map(field => t(field)).join(' · ')}</p>
      {hasDraft && <p className="ui-confirm-details">{t('Unapplied color changes in this group will be discarded.')}</p>}
    </ConfirmActionDialog>
  );
}
