// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Xem trước bằng khung diff đang dùng trong chat ===
import {useEffect, useId, useState, type ReactNode} from 'react';
import type {AppearancePreferences, PersonalizationColors, PalettePreferences} from '../../config/appearance.config';
import {DEFAULT_DIFF_COLORS} from '../../config/appearance.config';
import {DIFF_COLOR_FIELDS, DIFF_COLOR_PREVIEW, EXECUTION_MEMORY_COLOR_FIELD, EXECUTION_OVERLAY_COLOR_FIELDS, MEMORY_OVERLAY_COLOR_FIELDS, MEMORY_STORE_COLOR_FIELD, XML_COLOR_FIELD} from '../../config/settings.config';
import {normalizeHexInput} from '../../core/utils/appearance.util';
import {parseAgentDiff} from '../../core/utils/agentDiff.util';
import {useTranslation} from '../../effects/useTranslation.effect';
import {AgentDiffView} from './AgentDiffView';
import {DiffColorDialog} from './DiffColorDialog';
import {ThemePaletteSettings} from './ThemePaletteSettings';
import {MemoryCodeView} from './MemoryCodeView';
import {XmlCodeView} from './XmlCodeView';
import {OptionMenu} from '../ui/OptionMenu';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: null trả về màu theo giao diện ===
type OverlayKey = 'memoryOverlay' | 'executionMemoryOverlay';
type JsonFormatKey = 'memoryStoreJsonFormat' | 'executionMemoryJsonFormat';
type Preferences = PersonalizationColors & PalettePreferences & Pick<AppearancePreferences, OverlayKey | JsonFormatKey>;
interface Props {
  colors: Preferences;
  ready: boolean;
  error: string;
  onChange: (patch: Partial<Preferences>) => void;
}
type Draft = Partial<Record<keyof PersonalizationColors, string>>;
const PREVIEW = parseAgentDiff(DIFF_COLOR_PREVIEW);
const XML_PREVIEW = `<runtime_environment><mode name="code">enabled</mode>
  <approval_mode>ask</approval_mode>
  <current_date>2026-12-26</current_date>
  <project_selected>true</project_selected>
  <project_name>Apex Local</project_name></runtime_environment>`;

const MEMORY_STORE_BEFORE_PREVIEW = `{ "card_id": "mem_042",
  "title": "Review source",
  "type": "read",
  "status": "completed",
  "section_id": "reads" }`;
const MEMORY_STORE_AFTER_PREVIEW = `{ "card_id": "mem_043",
  "title": "Verify source",
  "type": "read",
  "status": "completed",
  "section_id": "answer" }`;
const EXECUTION_MEMORY_BEFORE_PREVIEW = `{ "summary": "Source found",
  "plan": ["Read", "Verify"],
  "expected_output": "Verified summary",
  "next_action": "Read source",
  "refs": ["S1"] }`;
const EXECUTION_MEMORY_AFTER_PREVIEW = `{ "summary": "Source read",
  "plan": ["Read", "Verify"],
  "expected_output": "Verified summary",
  "next_action": "Verify source",
  "refs": ["E1"] }`;
const COLOR_FIELDS = [...DIFF_COLOR_FIELDS, XML_COLOR_FIELD, MEMORY_STORE_COLOR_FIELD, EXECUTION_MEMORY_COLOR_FIELD, ...MEMORY_OVERLAY_COLOR_FIELDS, ...EXECUTION_OVERLAY_COLOR_FIELDS];
type Field = (typeof COLOR_FIELDS)[number];

export function PersonalizationSettings({colors, ready, error, onChange}: Props) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Cho phép sửa HEX từng ký tự ===
  const id = useId();
  const t = useTranslation();
  const [draft, setDraft] = useState<Draft>({});
  const [activeField, setActiveField] = useState<Field | null>(null);
  const [themeColors, setThemeColors] = useState<Draft>({});

  useEffect(() => {
    const root = document.documentElement;
    function readThemeColors() {
      const style = getComputedStyle(root);
      setThemeColors(Object.fromEntries(COLOR_FIELDS.map(({key, defaultToken}) =>
        [key, normalizeHexInput(style.getPropertyValue(defaultToken).trim()) ?? undefined])));
    }
    readThemeColors();
    const observer = new MutationObserver(readThemeColors);
    observer.observe(root, { attributes: true, attributeFilter: ['data-theme', 'data-theme-palette'] });
    return () => observer.disconnect();
  }, []);


  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Chỉ lưu HEX hợp lệ hoặc giá trị mặc định ===
  function changeColor(key: keyof PersonalizationColors, value: string | null) {
    setDraft(current => ({...current, [key]: undefined}));
    if (colors[key] !== value) onChange({[key]: value});
  }

  function commitHex(key: keyof PersonalizationColors) {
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

  function resetColors(fields: Partial<PersonalizationColors>) {
    setDraft(current => {
      const next = {...current};
      for (const key of Object.keys(fields) as (keyof PersonalizationColors)[]) delete next[key];
      return next;
    });
    onChange(fields);
  }

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Điều khiển màu và xem trước với thành phần dùng chung ===
  function renderField(field: Field) {
    const {key, label, inputLabel, pickerLabel} = field;
    const fieldId = `${id}-${key}`;
    const value = draft[key] ?? colors[key] ?? themeColors[key] ?? '';
    const invalid = !!value.trim() && !normalizeHexInput(value);
    return <div className="diff-color-field" key={key}>
      <label htmlFor={fieldId}>{t(label)}</label>
      <div className="diff-color-inputs">
        <button type="button" className="diff-color-swatch" data-color-key={key} aria-haspopup="dialog"
          aria-label={t(pickerLabel)}
          onClick={() => setActiveField(field)} />
        <input id={fieldId} className="ui-input diff-color-hex" value={value}
          aria-label={t(inputLabel)} aria-invalid={invalid} aria-describedby={invalid ? `${fieldId}-error` : undefined}
          spellCheck={false} autoComplete="off" maxLength={7}
          onChange={event => setDraft(current => ({...current, [key]: event.target.value}))}
          onBlur={() => commitHex(key)} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} />
      </div>
      {invalid && <small className="ui-field-error" id={`${fieldId}-error`}>{t('Enter a HEX color such as #216BC8.')}</small>}
    </div>;
  }

  function renderMemoryPreviews(kind: 'store' | 'execution', before: string, after: string) {
    return <div className="memory-preview-pair">
      <figure>
        <figcaption>{t('Memory before')}</figcaption>
        <MemoryCodeView source={before} kind={kind} flow="input" format="raw" />
      </figure>
      <figure>
        <figcaption>{t('Memory after')}</figcaption>
        <MemoryCodeView source={after} kind={kind} flow="output" format="raw" />
      </figure>
    </div>;
  }

  function renderColorSection(label: string, field: Field, preview: ReactNode, resetLabel: string, overlayKey?: OverlayKey) {
    const legendId = `${id}-section-${field.key}`;
    const fields = overlayKey === 'memoryOverlay' ? [field, ...MEMORY_OVERLAY_COLOR_FIELDS]
      : overlayKey === 'executionMemoryOverlay' ? [field, ...EXECUTION_OVERLAY_COLOR_FIELDS]
      : [field];
    const formatKey = overlayKey === 'memoryOverlay' ? 'memoryStoreJsonFormat' : 'executionMemoryJsonFormat';
    return <section className="single-color-section" aria-labelledby={legendId}>
      <fieldset className="appearance-fieldset appearance-section-divider" disabled={!ready}>
        <legend id={legendId}>{t(label)}</legend>
        <div className="single-color-layout">
          {fields.map(item => <div className="single-color-controls" key={item.key}>{renderField(item)}</div>)}
        </div>
        {overlayKey && <div className="memory-display-controls">
          <div className="diff-color-field">
            <label htmlFor={`${legendId}-overlay`}>{t('Memory flow overlay')}</label>
            <OptionMenu id={`${legendId}-overlay`} label={t('Memory flow overlay')}
              value={colors[overlayKey] ? 'show' : 'hide'}
              options={[{value:'show', label:t('Show overlay')}, {value:'hide', label:t('Hide overlay')}]}
              onChange={value => onChange({[overlayKey]: value === 'show'})} />
          </div>
          <div className="diff-color-field">
            <label htmlFor={`${legendId}-json`}>{t('JSON display')}</label>
            <OptionMenu id={`${legendId}-json`} label={t('JSON display')} value={colors[formatKey]}
              options={[{value:'raw', label:t('Original JSON')}, {value:'pretty', label:t('Formatted JSON')}]}
              onChange={value => {
                if (value === 'raw' || value === 'pretty') onChange({[formatKey]: value});
              }} />
          </div>
        </div>}
        <div className="single-color-preview">{preview}</div>
        <div className="single-color-actions">
          <button type="button" className="ui-button"
            onClick={() => resetColors(Object.fromEntries(fields.map(({key}) => [key, null])))}
            disabled={!fields.some(({key}) => colors[key] || draft[key] !== undefined)}>
            {t(resetLabel)}
          </button>
        </div>
      </fieldset>
    </section>;
  }

  return <div className="appearance-settings">
    <ThemePaletteSettings palettes={colors} ready={ready} onChange={onChange} />
    <fieldset className="appearance-fieldset appearance-section-divider" disabled={!ready}>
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
    {renderColorSection('XML syntax colors', XML_COLOR_FIELD, <XmlCodeView source={XML_PREVIEW} />, 'Reset XML color')}
    {renderColorSection('Memory store card color', MEMORY_STORE_COLOR_FIELD,
      renderMemoryPreviews('store', MEMORY_STORE_BEFORE_PREVIEW, MEMORY_STORE_AFTER_PREVIEW), 'Reset card color', 'memoryOverlay')}
    {renderColorSection('Execution memory card color', EXECUTION_MEMORY_COLOR_FIELD,
      renderMemoryPreviews('execution', EXECUTION_MEMORY_BEFORE_PREVIEW, EXECUTION_MEMORY_AFTER_PREVIEW), 'Reset card color', 'executionMemoryOverlay')}
    {activeField && <DiffColorDialog key={activeField.key} field={activeField} value={colors[activeField.key] ?? themeColors[activeField.key] ?? null}
      onClose={() => setActiveField(null)} onSave={savePickerColor} />}
    {!ready && <p role="status">{t('Loading preferences…')}</p>}
    {error && <p className="ui-field-error" role="alert">{t(error)}</p>}
  </div>;
}
