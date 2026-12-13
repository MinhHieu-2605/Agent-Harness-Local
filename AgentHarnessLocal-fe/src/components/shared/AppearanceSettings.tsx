// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Biểu mẫu chỉ nhận dữ liệu và chuyển thay đổi qua props ===
import { useId, useState } from 'react';
import { THEME_OPTIONS, UI_FONT_OPTIONS, UI_FONT_SIZE_OPTIONS } from '../../config/appearance.config';
import type { AppearancePreferences } from '../../config/appearance.config';
import { isValidSchedule } from '../../core/utils/appearance.util';
import { useTranslation } from '../../effects/useTranslation.effect';
import { MotionSettings } from './MotionSettings';
import { FrameRateSettings } from './FrameRateSettings';
import { OptionMenu } from '../ui/OptionMenu';
import { LanguageMenu } from './LanguageMenu';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Giá trị đã chuẩn hóa và callback do trang điều phối ===
interface AppearanceSettingsProps { preferences: AppearancePreferences; ready: boolean; error: string; onChange: (patch: Partial<AppearancePreferences>) => void; }

export function AppearanceSettings({preferences,ready,error,onChange}: AppearanceSettingsProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Cho phép sửa giờ tạm thời trước khi cặp giờ hợp lệ ===
  const id=useId();
  const t=useTranslation();
  const [schedule,setSchedule]=useState({dayStart:preferences.dayStart,nightStart:preferences.nightStart});
  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Không lưu lịch thiếu giờ hoặc trùng mốc ===
  const valid=isValidSchedule(schedule.dayStart,schedule.nightStart);
  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Áp dụng ngay khi lựa chọn hợp lệ ===
  function changeTime(key: 'dayStart'|'nightStart',value: string) {
    setSchedule(current=>({...current,[key]:value}));
  }
  function saveSchedule() { if(valid && (schedule.dayStart!==preferences.dayStart || schedule.nightStart!==preferences.nightStart))onChange(schedule); }
  function changeLanguage(value: string) { if(value==='en'||value==='vi')onChange({language:value}); }
  function changeUiFont(value: string) {
    const font = UI_FONT_OPTIONS.find(option => option.value === value);
    if (font) onChange({ uiFont: font.value });
  }
  function changeUiFontSize(value: string) {
    const size = UI_FONT_SIZE_OPTIONS.find(option => String(option) === value);
    if (size) onChange({ uiFontSize: size });
  }
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Các lựa chọn có nhãn và hỗ trợ bàn phím gốc ===
  return <div className="appearance-settings">
    {!ready && <p role="status">{t('Loading preferences…')}</p>}
    <fieldset className="appearance-fieldset" disabled={!ready}>
      <legend>{t('Theme')}</legend><p className="appearance-description">{t('Choose how Apex Local looks.')}</p>
      <div className="theme-options">{THEME_OPTIONS.map(option=><label className="theme-option" key={option.value}>
        <span className={`theme-preview theme-preview--${option.value}`} aria-hidden="true"><span className="theme-preview-sidebar" /><span className="theme-preview-content"><span /><span /></span></span>
        <span className="theme-option-label"><input type="radio" name={`${id}-theme`} value={option.value} checked={preferences.theme===option.value} onChange={()=>onChange({theme:option.value})} /><span>{t(option.label)}</span></span>
      </label>)}</div>
      {preferences.theme==='scheduled' && <div className="appearance-schedule" onBlur={saveSchedule}>
        <label className="ui-field"><span>{t('Light theme starts')}</span><input className="ui-input" type="time" value={schedule.dayStart} onChange={event=>changeTime('dayStart',event.target.value)} aria-invalid={!valid} aria-describedby={`${id}-schedule-note`} /></label>
        <label className="ui-field"><span>{t('Dark theme starts')}</span><input className="ui-input" type="time" value={schedule.nightStart} onChange={event=>changeTime('nightStart',event.target.value)} aria-invalid={!valid} aria-describedby={`${id}-schedule-note`} /></label>
        <p id={`${id}-schedule-note`} className={valid?'appearance-description':'ui-field-error'} role={valid?undefined:'alert'}>{t(valid?'Uses your computer’s local time.':'Start times must be different.')}</p>
      </div>}
    </fieldset>
    <div className="appearance-language"><label htmlFor={`${id}-language`}>{t('Language')}</label><LanguageMenu id={`${id}-language`} value={preferences.language} onChange={changeLanguage} disabled={!ready} /></div>
    <fieldset className="appearance-fieldset appearance-typography" disabled={!ready}>
      <legend>{t('Typography')}</legend>
      <div className="ui-field">
        <label htmlFor={`${id}-font`}>{t('Font family')}</label>
        <OptionMenu id={`${id}-font`} label={t('Font family')} value={preferences.uiFont} disabled={!ready}
          options={UI_FONT_OPTIONS.map(option => {
            const label = t(option.label);
            return { value: option.value, label, preview: <span data-font-preview={option.value}>{label}</span> };
          })}
          onChange={changeUiFont} />
      </div>
      <div className="ui-field">
        <label htmlFor={`${id}-font-size`}>{t('Font size')}</label>
        <OptionMenu id={`${id}-font-size`} label={t('Font size')} value={String(preferences.uiFontSize)} disabled={!ready}
          options={UI_FONT_SIZE_OPTIONS.map(size => ({
            value: String(size), label: `${size} px`, preview: <span style={{ fontSize: size }}>{size} px</span>,
          }))}
          onChange={changeUiFontSize} />
      </div>
    </fieldset>
    <FrameRateSettings value={preferences.frameRate} disabled={!ready} onChange={frameRate=>onChange({frameRate})} />
    <MotionSettings value={preferences.motion} disabled={!ready} onChange={motion=>onChange({motion})} />
    {error && <p className="ui-field-error" role="alert">{t(error)}</p>}
  </div>;
}
