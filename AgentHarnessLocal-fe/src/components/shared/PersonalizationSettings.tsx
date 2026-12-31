// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Xem trước bằng khung diff đang dùng trong chat ===
import {useEffect, useId, useState, type ReactNode} from 'react';
import type {AppearancePreferences, PersonalizationColors, PalettePreferences} from '../../config/appearance.config';
import {DIFF_COLOR_FIELDS, DIFF_COLOR_PREVIEW, EXECUTION_MEMORY_COLOR_FIELD, EXECUTION_OVERLAY_COLOR_FIELDS, MEMORY_OVERLAY_COLOR_FIELDS, MEMORY_STORE_COLOR_FIELD, XML_COLOR_FIELD} from '../../config/settings.config';
import {normalizeHexInput} from '../../core/utils/appearance.util';
import {parseAgentDiff} from '../../core/utils/agentDiff.util';
import {useTranslation} from '../../effects/useTranslation.effect';
import {AgentDiffView} from './AgentDiffView';
import {DiffColorDialog} from './DiffColorDialog';
import {ThemePaletteSettings} from './ThemePaletteSettings';
import {RestoreColorsDialog} from './RestoreColorsDialog';
import {MemoryCodeView} from './MemoryCodeView';
import {XmlCodeView} from './XmlCodeView';
import {OptionMenu} from '../ui/OptionMenu';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: null trả về màu theo giao diện ===
type OverlayKey = 'memoryOverlay' | 'executionMemoryOverlay';
type JsonFormatKey = 'memoryStoreJsonFormat' | 'executionMemoryJsonFormat';
type ContrastKey = 'memoryStoreAutoContrast' | 'executionMemoryAutoContrast';
type Preferences = PersonalizationColors & PalettePreferences & Pick<AppearancePreferences, OverlayKey | JsonFormatKey | ContrastKey>;
interface Props {
  colors: Preferences;
  ready: boolean;
  error: string;
  onChange: (patch: Partial<Preferences>) => void;
}
type Draft = Partial<Record<keyof PersonalizationColors, string>>;
type RestoreTarget = {label: string; fields: readonly Field[]};
// Keep unconfirmed colors in this renderer when the settings route unmounts.
let pendingColorEdits: Draft = {};

const PREVIEW = parseAgentDiff(DIFF_COLOR_PREVIEW);
const XML_PREVIEW = `<runtime_environment><mode name="code">enabled</mode>
  <approval_mode>ask</approval_mode>
  <current_date>2026-12-26</current_date>
  <project_selected>true</project_selected>
  <project_name>Apex Local</project_name></runtime_environment>`;

const MEMORY_STORE_BEFORE_PREVIEW = JSON.stringify({
  card_id: 'mem_042', title: 'Review source', type: 'read', status: 'completed', section_id: 'reads',
});
const MEMORY_STORE_AFTER_PREVIEW = JSON.stringify({
  card_id: 'mem_043', title: 'Verify source', type: 'read', status: 'completed', section_id: 'answer',
});
const EXECUTION_MEMORY_BEFORE_PREVIEW = JSON.stringify({
  summary: 'Source found', plan: ['Read', 'Verify'], expected_output: 'Verified summary',
  next_action: 'Read source', refs: ['S1'],
});
const EXECUTION_MEMORY_AFTER_PREVIEW = JSON.stringify({
  summary: 'Source read', plan: ['Read', 'Verify'], expected_output: 'Verified summary',
  next_action: 'Verify source', refs: ['E1'],
});
const COLOR_FIELDS = [...DIFF_COLOR_FIELDS, XML_COLOR_FIELD, MEMORY_STORE_COLOR_FIELD, EXECUTION_MEMORY_COLOR_FIELD, ...MEMORY_OVERLAY_COLOR_FIELDS, ...EXECUTION_OVERLAY_COLOR_FIELDS];
type Field = (typeof COLOR_FIELDS)[number];

export function PersonalizationSettings({colors, ready, error, onChange}: Props) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Cho phép sửa HEX từng ký tự ===
  const id = useId();
  const t = useTranslation();
  const [pending, setPending] = useState(pendingColorEdits);
  const [restoreTarget, setRestoreTarget] = useState<RestoreTarget | null>(null);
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
  function stageColors(patch: Draft) {
    pendingColorEdits = {...pendingColorEdits, ...patch};
    setPending(pendingColorEdits);
  }

  function changeColor(key: keyof PersonalizationColors, value: string) {
    stageColors({[key]: value === colors[key] ? undefined : value});
  }

  function commitHex(key: keyof PersonalizationColors) {
    const value = pending[key]?.trim();
    if (value === undefined) return;
    const hex = normalizeHexInput(value);
    if (hex) changeColor(key, hex);
  }

  function savePickerColor(value: string) {
    if (!activeField) return;
    changeColor(activeField.key, value);
    setActiveField(null);
  }

  function fieldValue(key: keyof PersonalizationColors) {
    const value = pending[key];
    return value ?? colors[key] ?? themeColors[key] ?? '';
  }

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Điều khiển màu và xem trước với thành phần dùng chung ===
  function renderField(field: Field) {
    const {key, label, inputLabel, pickerLabel} = field;
    const fieldId = `${id}-${key}`;
    const value = fieldValue(key);
    const staged = pending[key] !== undefined;
    const invalid = staged && !normalizeHexInput(value);
    return <div className="diff-color-field" key={key}>
      <label htmlFor={fieldId}>{t(label)}</label>
      <div className="diff-color-inputs">
        <button type="button" className="diff-color-swatch" data-color-key={key} aria-haspopup="dialog"
          aria-label={t(pickerLabel)} style={staged ? {backgroundColor: normalizeHexInput(value) ?? undefined} : undefined}
          onClick={() => setActiveField(field)} />
        <input id={fieldId} className="ui-input diff-color-hex" value={value}
          aria-label={t(inputLabel)} aria-invalid={invalid} aria-describedby={invalid ? `${fieldId}-error` : undefined}
          spellCheck={false} autoComplete="off" maxLength={7}
          onChange={event => stageColors({[key]: event.target.value})}
          onBlur={() => commitHex(key)} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} />
      </div>
      {invalid && <small className="ui-field-error" id={`${fieldId}-error`}>{t('Enter a HEX color such as #216BC8.')}</small>}
    </div>;
  }

  function renderMemoryPreviews(kind: 'store' | 'execution', before: string, after: string) {
    const format = kind === 'store' ? colors.memoryStoreJsonFormat : colors.executionMemoryJsonFormat;
    return <div className="memory-preview-pair">
      <figure>
        <figcaption>{t('Memory before')}</figcaption>
        <MemoryCodeView source={before} kind={kind} flow="input" format={format} />
      </figure>
      <figure>
        <figcaption>{t('Memory after')}</figcaption>
        <MemoryCodeView source={after} kind={kind} flow="output" format={format} />
      </figure>
    </div>;
  }

  function restoreDefaultColors() {
    if (!restoreTarget) return;
    const saved = restoreTarget.fields.filter(({key}) => colors[key] !== null);
    if (saved.length > 0) onChange(Object.fromEntries(saved.map(({key}) => [key, null])));
    stageColors(Object.fromEntries(restoreTarget.fields.map(({key}) => [key, undefined])));
    setRestoreTarget(null);
  }

  function renderColorActions(label: string, fields: readonly Field[]) {
    const unconfirmed = fields.filter(({key}) => pending[key] !== undefined);
    const canApply = unconfirmed.length > 0
      && unconfirmed.every(({key}) => normalizeHexInput(pending[key] ?? ''));

    function applyColors() {
      if (!canApply) return;
      const patch = Object.fromEntries(unconfirmed.map(({key}) => [key, normalizeHexInput(pending[key] ?? '')]));
      onChange(patch);
      stageColors(Object.fromEntries(unconfirmed.map(({key}) => [key, undefined])));
    }
    return <div className="single-color-actions">
      <button type="button" className="ui-button"
        aria-haspopup="dialog" onClick={() => setRestoreTarget({label, fields})}
        disabled={!fields.some(({key}) => colors[key] || pending[key] !== undefined)}>
        {t('Restore default colors')}
      </button>
      <button type="button" className="ui-button ui-button-primary" disabled={!canApply} onClick={applyColors}
        data-tooltip={unconfirmed.length > 0 ? t('Apply colors') : undefined}>
        {t(unconfirmed.length > 0 ? 'Unconfirmed colors' : 'Apply colors')}
      </button>
    </div>;
  }

  function renderColorSection(label: string, field: Field, preview: ReactNode, overlayKey?: OverlayKey) {
    const legendId = `${id}-section-${field.key}`;
    const fields = overlayKey === 'memoryOverlay' ? [field, ...MEMORY_OVERLAY_COLOR_FIELDS]
      : overlayKey === 'executionMemoryOverlay' ? [field, ...EXECUTION_OVERLAY_COLOR_FIELDS]
      : [field];
    const formatKey = overlayKey === 'memoryOverlay' ? 'memoryStoreJsonFormat' : 'executionMemoryJsonFormat';
    const contrastKey = overlayKey === 'memoryOverlay' ? 'memoryStoreAutoContrast' : 'executionMemoryAutoContrast';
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
          <div className="diff-color-field">
            <label htmlFor={`${legendId}-contrast`}>{t('Text contrast')}</label>
            <OptionMenu id={`${legendId}-contrast`} label={t('Text contrast')}
              value={colors[contrastKey] ? 'automatic' : 'chosen'}
              options={[{value:'automatic', label:t('Automatic contrast')}, {value:'chosen', label:t('Use chosen colors')}]}
              onChange={value => onChange({[contrastKey]: value === 'automatic'})} />
          </div>
        </div>}
        <div className="single-color-preview">{preview}</div>
        {renderColorActions(label, fields)}
      </fieldset>
    </section>;
  }

  return <div className="appearance-settings">
    <ThemePaletteSettings palettes={colors} ready={ready} onChange={onChange} />
    <fieldset className="appearance-fieldset appearance-section-divider" disabled={!ready}>
      <legend>{t('Code change colors')}</legend>
      <div className="diff-color-fields">{DIFF_COLOR_FIELDS.map(renderField)}</div>
      <section className="diff-color-preview" aria-labelledby={`${id}-preview`}>
        <h2 id={`${id}-preview`}>{t('Preview changes')}</h2>
        <AgentDiffView source={DIFF_COLOR_PREVIEW} parsed={PREVIEW} filename="example.ts" />
      </section>
      {renderColorActions('Code change colors', DIFF_COLOR_FIELDS)}
    </fieldset>
    {renderColorSection('XML syntax colors', XML_COLOR_FIELD, <XmlCodeView source={XML_PREVIEW} />)}
    {renderColorSection('Memory store card color', MEMORY_STORE_COLOR_FIELD,
      renderMemoryPreviews('store', MEMORY_STORE_BEFORE_PREVIEW, MEMORY_STORE_AFTER_PREVIEW), 'memoryOverlay')}
    {renderColorSection('Execution memory card color', EXECUTION_MEMORY_COLOR_FIELD,
      renderMemoryPreviews('execution', EXECUTION_MEMORY_BEFORE_PREVIEW, EXECUTION_MEMORY_AFTER_PREVIEW), 'executionMemoryOverlay')}
    {activeField && <DiffColorDialog key={activeField.key} field={activeField} value={normalizeHexInput(fieldValue(activeField.key))}
      onClose={() => setActiveField(null)} onSave={savePickerColor} />}
    {restoreTarget && <RestoreColorsDialog group={restoreTarget.label} fields={restoreTarget.fields.map(({label}) => {
        if (label === 'Memory before') return 'Before overlay color';
        if (label === 'Memory after') return 'After overlay color';
        return label;
      })}
      hasDraft={restoreTarget.fields.some(({key}) => pending[key] !== undefined)}
      onClose={() => setRestoreTarget(null)} onConfirm={restoreDefaultColors} />}
    {!ready && <p role="status">{t('Loading preferences…')}</p>}
    {error && <p className="ui-field-error" role="alert">{t(error)}</p>}
  </div>;
}
