// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Biểu mẫu chỉ nhận dữ liệu và chuyển thay đổi qua props ===
import { useId, useState } from 'react';
import { THEME_OPTIONS } from '../../config/appearance.config';
import type { AppearancePreferences } from '../../config/appearance.config';
import { isValidSchedule } from '../../core/utils/appearance.util';
import { useTranslation } from '../../effects/useTranslation.effect';
import { MotionSettings } from './MotionSettings';
import { FrameRateSettings } from './FrameRateSettings';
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
    <FrameRateSettings value={preferences.frameRate} disabled={!ready} onChange={frameRate=>onChange({frameRate})} />
    <MotionSettings value={preferences.motion} disabled={!ready} onChange={motion=>onChange({motion})} />
    <p className="appearance-description">{t('Changes are saved automatically.')}</p>
    {error && <p className="ui-field-error" role="alert">{t(error)}</p>}
  </div>;
}
