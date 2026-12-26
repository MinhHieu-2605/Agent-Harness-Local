// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Xem trước bằng khung diff đang dùng trong chat ===
import {useId, useState} from 'react';
import type {CodeColors, PalettePreferences} from '../../config/appearance.config';
import {DEFAULT_DIFF_COLORS, DEFAULT_XML_COLORS} from '../../config/appearance.config';
import {DIFF_COLOR_FIELDS, DIFF_COLOR_PREVIEW, XML_COLOR_FIELD} from '../../config/settings.config';
import {normalizeHexInput} from '../../core/utils/appearance.util';
import {parseAgentDiff} from '../../core/utils/agentDiff.util';
import {useTranslation} from '../../effects/useTranslation.effect';
import {AgentDiffView} from './AgentDiffView';
import {DiffColorDialog} from './DiffColorDialog';
import {ThemePaletteSettings} from './ThemePaletteSettings';
import {XmlCodeView} from './XmlCodeView';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: null trả về màu theo giao diện ===
interface Props {
  colors: CodeColors & PalettePreferences;
  ready: boolean;
  error: string;
  onChange: (patch: Partial<CodeColors & PalettePreferences>) => void;
}
type Field = (typeof DIFF_COLOR_FIELDS)[number] | typeof XML_COLOR_FIELD;
type Draft = Partial<Record<keyof CodeColors, string>>;
const PREVIEW = parseAgentDiff(DIFF_COLOR_PREVIEW);
const XML_PREVIEW = '<runtime_environment>\n  <mode name="code">enabled</mode>\n</runtime_environment>';

export function PersonalizationSettings({colors, ready, error, onChange}: Props) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Cho phép sửa HEX từng ký tự ===
  const id = useId();
  const t = useTranslation();
  const [draft, setDraft] = useState<Draft>({});
  const [activeField, setActiveField] = useState<Field | null>(null);

  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Chỉ lưu HEX hợp lệ hoặc giá trị mặc định ===
  function changeColor(key: keyof CodeColors, value: string | null) {
    setDraft(current => ({...current, [key]: undefined}));
    if (colors[key] !== value) onChange({[key]: value});
  }

  function commitHex(key: keyof CodeColors) {
    const value = draft[key]?.trim();
    if (value === undefined) return;
    const hex = normalizeHexInput(value);
    if (!value || hex) changeColor(key, hex);
  }

  function savePickerColor(value: string) {
    if (!activeField) return;
    changeColor(activeField.key, value);
    setActiveField(null);
  }

  function resetColors(fields: Partial<CodeColors>) {
    setDraft(current => {
      const next = {...current};
      for (const key of Object.keys(fields) as (keyof CodeColors)[]) delete next[key];
      return next;
    });
    onChange(fields);
  }

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Hai màu độc lập và bản xem trước cùng token với chat ===
  function renderField(field: Field) {
    const {key, label, inputLabel, pickerLabel} = field;
    const fieldId = `${id}-${key}`;
    const value = draft[key] ?? colors[key] ?? '';
    const invalid = !!value.trim() && !normalizeHexInput(value);
    return <div className="diff-color-field" key={key}>
      <label htmlFor={fieldId}>{t(label)}</label>
      <div className="diff-color-inputs">
        <button type="button" className="diff-color-swatch" data-color-key={key} aria-haspopup="dialog"
          aria-label={t(pickerLabel)}
          onClick={() => setActiveField(field)} />
        <input id={fieldId} className="ui-input diff-color-hex" value={value} placeholder={t('Theme default')}
          aria-label={t(inputLabel)} aria-invalid={invalid} aria-describedby={invalid ? `${fieldId}-error` : undefined}
          spellCheck={false} autoComplete="off" maxLength={7}
          onChange={event => setDraft(current => ({...current, [key]: event.target.value}))}
          onBlur={() => commitHex(key)} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} />
      </div>
      {invalid && <small className="ui-field-error" id={`${fieldId}-error`}>{t('Enter a HEX color such as #216BC8.')}</small>}
    </div>;
  }

  return <div className="appearance-settings">
    <ThemePaletteSettings palettes={colors} ready={ready} onChange={onChange} />
    <fieldset className="appearance-fieldset" disabled={!ready}>
      <legend>{t('Code change colors')}</legend>
      <div className="diff-color-fields">{DIFF_COLOR_FIELDS.map(renderField)}</div>
      <button type="button" className="ui-button diff-color-reset" onClick={() => resetColors(DEFAULT_DIFF_COLORS)}
        disabled={!colors.diffAddColor && !colors.diffRemoveColor && !DIFF_COLOR_FIELDS.some(({key}) => draft[key] !== undefined)}>
        {t('Reset diff colors')}
      </button>
    </fieldset>
    <section className="diff-color-preview" aria-labelledby={`${id}-preview`}>
      <h2 id={`${id}-preview`}>{t('Preview changes')}</h2>
      <AgentDiffView source={DIFF_COLOR_PREVIEW} parsed={PREVIEW} filename="example.ts" />
    </section>
    <section className="xml-color-section" aria-labelledby={`${id}-xml-colors`}>
      <fieldset className="appearance-fieldset" disabled={!ready}>
        <legend id={`${id}-xml-colors`}>{t('XML syntax colors')}</legend>
        <div className="xml-color-controls">{renderField(XML_COLOR_FIELD)}</div>
        <section className="xml-color-preview" aria-labelledby={`${id}-xml-preview`}>
          <h2 id={`${id}-xml-preview`}>{t('XML preview')}</h2>
          <XmlCodeView source={XML_PREVIEW} />
        </section>
        <div className="xml-color-actions">
          <button type="button" className="ui-button" onClick={() => resetColors(DEFAULT_XML_COLORS)}
            disabled={!colors.xmlTagColor && draft.xmlTagColor === undefined}>
            {t('Reset XML color')}
          </button>
        </div>
      </fieldset>
    </section>
    {activeField && <DiffColorDialog key={activeField.key} field={activeField} value={colors[activeField.key]}
      onClose={() => setActiveField(null)} onSave={savePickerColor} />}
    {!ready && <p role="status">{t('Loading preferences…')}</p>}
    {error && <p className="ui-field-error" role="alert">{t(error)}</p>}
  </div>;
}
