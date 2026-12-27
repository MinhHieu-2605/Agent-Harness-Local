// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Hiển thị màu người dùng chọn ===
import {useId, useState} from 'react';
import type {CSSProperties, FormEvent} from 'react';
import {DEFAULT_PALETTES, PALETTE_KEYS} from '../../config/appearance.config';
import type {PaletteMode, PalettePreferences, ThemePalette} from '../../config/appearance.config';
import {normalizeHexInput} from '../../core/utils/appearance.util';
import {paletteScheme} from '../../core/utils/themePalette.util';
import {useTranslation} from '../../effects/useTranslation.effect';
import {DiffColorDialog} from './DiffColorDialog';
import {RestoreColorsDialog} from './RestoreColorsDialog';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Tùy chỉnh riêng cho từng chế độ ===
const FIELDS = [
  {key: 'background', label: 'Background color', pickerLabel: 'Choose background color'},
  {key: 'primary', label: 'Primary color', pickerLabel: 'Choose primary color'},
  {key: 'accent', label: 'Accent color', pickerLabel: 'Choose accent color'},
] as const;
type Field = typeof FIELDS[number];

interface Props {
  palettes: PalettePreferences;
  ready: boolean;
  onChange: (patch: Partial<PalettePreferences>) => void;
}

export function ThemePaletteSettings({palettes, ready, onChange}: Props) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Bản nháp chưa áp dụng ===
  const id = useId();
  const t = useTranslation();
  const [mode, setMode] = useState<PaletteMode>('dark');
  const [drafts, setDrafts] = useState<Partial<Record<PaletteMode, Partial<ThemePalette>>>>({});
  const [picker, setPicker] = useState<Field | null>(null);
  const [showRestore, setShowRestore] = useState(false);

  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Ô HEX sai giữ màu xem trước gần nhất đã lưu ===
  const preference = PALETTE_KEYS[mode];
  const saved = palettes[preference];
  const initial = saved ?? DEFAULT_PALETTES[mode];
  const inputs = {...initial, ...drafts[mode]};
  const preview = {...initial};
  for (const {key} of FIELDS) preview[key] = normalizeHexInput(inputs[key]) ?? initial[key];
  const valid = FIELDS.every(({key}) => normalizeHexInput(inputs[key]));
  const changed = FIELDS.some(({key}) => preview[key] !== initial[key]);

  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Áp dụng hoặc đặt lại từng bảng màu ===
  function edit(key: keyof ThemePalette, value: string) {
    setDrafts(current => ({...current, [mode]: {...current[mode], [key]: value}}));
  }

  function clearDraft() {
    setDrafts(current => ({...current, [mode]: undefined}));
  }

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready || !valid || !changed) return;
    onChange({[preference]: preview});
    clearDraft();
  }

  function reset() {
    clearDraft();
    if (saved) onChange({[preference]: null});
    setShowRestore(false);
  }

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Màu nhập, dải xem trước và hành động lưu ===
  return <>
    <form className="theme-palette" onSubmit={apply}>
      <fieldset className="appearance-fieldset" disabled={!ready}>
        <legend>{t('Interface colors')}</legend>
        <div className="theme-palette-modes" role="group" aria-label={t('Palette mode')}>
          <button type="button" className="ui-button" aria-pressed={mode === 'dark'} onClick={() => setMode('dark')}>{t('Dark')}</button>
          <button type="button" className="ui-button" aria-pressed={mode === 'light'} onClick={() => setMode('light')}>{t('Light')}</button>
        </div>
        <div className="theme-palette-fields">
          {FIELDS.map(field => {
            const fieldId = `${id}-${field.key}`;
            const invalid = !normalizeHexInput(inputs[field.key]);
            return <div className="diff-color-field" key={field.key}>
              <label htmlFor={fieldId}>{t(field.label)}</label>
              <div className="diff-color-inputs">
                <button type="button" className="diff-color-swatch" aria-haspopup="dialog"
                  aria-label={t(field.pickerLabel)} style={{backgroundColor: preview[field.key]}} onClick={() => setPicker(field)} />
                <input id={fieldId} className="ui-input diff-color-hex" value={inputs[field.key]} maxLength={7}
                  autoComplete="off" spellCheck={false} aria-invalid={invalid}
                  aria-describedby={invalid ? `${fieldId}-error` : undefined}
                  onChange={event => edit(field.key, event.target.value)} />
              </div>
              {invalid && <small className="ui-field-error" id={`${fieldId}-error`}>{t('Enter a HEX color such as #216BC8.')}</small>}
            </div>;
          })}
        </div>
        <div className="theme-palette-preview" role="group" aria-label={t('Interface preview')}>
          {FIELDS.map(({key, label}) => <span key={key} className="theme-palette-sample"
            data-tone={paletteScheme(preview[key])} style={{'--sample-color': preview[key]} as CSSProperties}>
            {t(label)}
          </span>)}
        </div>
        <div className="theme-palette-actions">
          <button type="button" className="ui-button" aria-haspopup="dialog" disabled={!saved && !drafts[mode]} onClick={() => setShowRestore(true)}>{t('Restore default colors')}</button>
          <button type="submit" className="ui-button ui-button-primary" disabled={!valid || !changed}>{t('Apply colors')}</button>
        </div>
      </fieldset>
    </form>
    {showRestore && <RestoreColorsDialog group="Interface colors" variant={mode === 'dark' ? 'Dark' : 'Light'}
      fields={FIELDS.map(({label}) => label)} hasDraft={Boolean(drafts[mode])}
      onClose={() => setShowRestore(false)} onConfirm={reset} />}
    {picker && <DiffColorDialog key={picker.key} field={{...picker, inputLabel: picker.label}}
      value={preview[picker.key]} onClose={() => setPicker(null)}
      onSave={value => {edit(picker.key, value);setPicker(null);}} />}
  </>;
}
