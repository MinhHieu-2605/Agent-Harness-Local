// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Menu của app và hồ sơ SSH ===
import { useId } from 'react';
import { SSH_BACKGROUND_OPTIONS } from '../../config/settings.config';
import type { SshBackgroundPreference } from '../../config/settings.config';
import { useSshBackgroundProfiles } from '../../core/hooks/useSshBackgroundProfiles.hook';
import { useTranslation } from '../../effects/useTranslation.effect';
import { OptionMenu } from '../ui/OptionMenu';

interface Props {
  value: SshBackgroundPreference;
  enabled: boolean;
  ready: boolean;
  onChange: (value: SshBackgroundPreference) => void;
}

export function SshBackgroundSettings({ value, enabled, ready, onChange }: Props) {
  const t = useTranslation();
  const id = useId();
  const label = t('Keep SSH connections');
  const selected = value.mode === 'selected';
  const { profiles, error } = useSshBackgroundProfiles(selected && enabled && ready);

  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Lưu theo ID hồ sơ, kể cả khi đổi tên máy ===
  function chooseMode(next: string) {
    const choice = SSH_BACKGROUND_OPTIONS.find(option => option.value === next);
    if (choice && choice.value !== value.mode) onChange({ ...value, mode: choice.value });
  }

  function chooseProfile(id: string, keep: boolean) {
    const profileIds = keep ? [...value.profileIds, id] : value.profileIds.filter(profile => profile !== id);
    onChange({ ...value, profileIds });
  }

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Hiện danh sách máy chỉ khi chọn theo hồ sơ ===
  return <div className="general-setting-row ssh-background-setting">
    <label htmlFor={id}>{label}</label>
    <div className="ssh-background-controls">
      <OptionMenu id={id} label={label} value={value.mode} disabled={!ready || !enabled}
        options={SSH_BACKGROUND_OPTIONS.map(option => ({ ...option, label: t(option.label) }))}
        onChange={chooseMode} />
      {selected && enabled && (
        error ? <p className="ui-field-error" role="alert">{t('Could not load SSH servers.')}</p>
          : profiles.length > 0 ? <fieldset className="ssh-background-servers" aria-label={t('Choose servers')} disabled={!ready}>
            {profiles.map(profile => <label key={profile.id}>
              <input type="checkbox" checked={value.profileIds.includes(profile.id)}
                onChange={event => chooseProfile(profile.id, event.target.checked)} />
              <span>{profile.name || profile.host}<small>{profile.username}@{profile.host}:{profile.port}</small></span>
            </label>)}
          </fieldset>
          : <p className="ssh-background-empty">{t('No SSH servers saved.')}</p>
      )}
    </div>
  </div>;
}
