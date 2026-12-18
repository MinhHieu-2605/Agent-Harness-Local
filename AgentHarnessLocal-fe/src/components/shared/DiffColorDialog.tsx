// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Bảng màu dùng dialog và token có sẵn của app ===
import {useId, useState} from 'react';
import type {CSSProperties, FormEvent} from 'react';
import {DIFF_COLOR_PALETTE} from '../../config/settings.config';
import {normalizeHexInput} from '../../core/utils/appearance.util';
import {useTranslation} from '../../effects/useTranslation.effect';
import {Icon} from '../ui/Icon';
import {SettingsFormDialog} from '../ui/SettingsFormDialog';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Bản nháp chỉ áp dụng khi lưu ===
interface Props {
  field: {key: string; pickerLabel: string; inputLabel: string};
  value: string | null;
  onClose: () => void;
  onSave: (color: string) => void;
}

export function DiffColorDialog({field, value, onClose, onSave}: Props) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Bản nháp dùng chung giữa bảng màu và ô HEX ===
  const id = useId();
  const t = useTranslation();
  const [draft, setDraft] = useState(value ?? '');

  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Màu sai chỉ báo trong dialog ===
  const color = normalizeHexInput(draft);
  const invalid = !!draft.trim() && !color;

  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Lưu màu khi submit form ===
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (color) onSave(color);
  }

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Chọn mẫu màu hoặc nhập HEX tùy ý ===
  return <SettingsFormDialog title={field.pickerLabel} busy={false} submitDisabled={!color} onClose={onClose} onSubmit={submit}>
    <div className="diff-palette" role="group" aria-label={t('Color palette')}>
      {DIFF_COLOR_PALETTE.map(sample => <button key={sample} type="button" className="diff-palette-swatch"
        aria-label={sample.toUpperCase()} aria-pressed={color === sample} data-tooltip={sample.toUpperCase()}
        style={{'--swatch-color':sample} as CSSProperties} onClick={() => setDraft(sample)}>
        {color === sample && <Icon name="check" />}
      </button>)}
    </div>
    <div className="diff-color-dialog-field">
      <label htmlFor={id}>{t('Custom color')}</label>
      <div className="diff-color-inputs">
        <span className="diff-color-swatch" data-color-key={field.key} style={{backgroundColor:color ?? undefined}} aria-hidden="true" />
        <input id={id} className="ui-input diff-color-hex" value={draft} placeholder="#216BC8"
          aria-label={t(field.inputLabel)} aria-invalid={invalid} aria-describedby={invalid ? `${id}-error` : undefined}
          spellCheck={false} autoComplete="off" maxLength={7} onChange={event => setDraft(event.target.value)} />
      </div>
      {invalid && <small className="ui-field-error" id={`${id}-error`}>{t('Enter a HEX color such as #216BC8.')}</small>}
    </div>
  </SettingsFormDialog>;
}
