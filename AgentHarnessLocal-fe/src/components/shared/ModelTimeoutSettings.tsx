// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Ô nhập thời gian chờ và nhãn dịch ===
import { useId } from 'react';
import type { FormEvent } from 'react';
import { MAX_MODEL_SETTING_VALUE } from '../../config/models.config';
import { useTranslation } from '../../effects/useTranslation.effect';
import { OptionMenu } from '../ui/OptionMenu';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Dữ liệu lưu và callback do trang cung cấp ===
export interface OptionalModelSetting {
  draft: string | null;
  ready: boolean;
  saving: boolean;
  canSave: boolean;
  error: string;
  onChange: (draft: string | null) => void;
  onSave: () => Promise<void>;
}

export function ModelTimeoutSettings({ timeout, limit }: { timeout: OptionalModelSetting; limit: OptionalModelSetting }) {
  const t = useTranslation();

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Thông số thực thi dùng chung ===
  return <section className="model-execution-settings" aria-label={t('Execution settings')}>
    <OptionalModelSettingRow label={t('Model wait time')} numberLabel={t('Seconds per call')} setting={timeout} />
    <OptionalModelSettingRow label={t('Tool call limit')} numberLabel={t('Calls per turn')} setting={limit} />
  </section>;
}

function OptionalModelSettingRow({ label, numberLabel, setting }: {
  label: string;
  numberLabel: string;
  setting: OptionalModelSetting;
}) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Liên kết nhãn với bộ chọn ===
  const id = useId();
  const t = useTranslation();
  const { draft, ready, saving, canSave, error, onChange, onSave } = setting;

  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Lưu khi bấm nút hoặc Enter ===
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (canSave) void onSave();
  }

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Chỉ hiện ô số khi chọn đặt giới hạn ===
  return <>
    <form className="model-setting-row" aria-label={label} onSubmit={submit}>
      <label htmlFor={id}>{label}</label>
      <div className="model-limit-controls">
        <OptionMenu id={id} label={label}
          value={draft === null ? 'unlimited' : 'limited'}
          options={[
            { value: 'unlimited', label: t('Unlimited') },
            { value: 'limited', label: t('Set a limit') },
          ]}
          disabled={!ready || saving}
          onChange={value => onChange(value === 'unlimited' ? null : draft ?? '')} />
        {draft !== null && <input className="ui-input" type="number" min="1" max={MAX_MODEL_SETTING_VALUE} step="1"
          inputMode="numeric" value={draft} aria-label={numberLabel} placeholder={numberLabel}
          disabled={!ready || saving} onChange={event => onChange(event.target.value)} />}
        {(canSave || saving) && <button type="submit" className="ui-button" disabled={saving}>
          {t(saving ? 'Saving…' : 'Save')}
        </button>}
      </div>
    </form>
    {error && <p className="ui-field-error" role="alert">{t(error)}</p>}
  </>;
}
