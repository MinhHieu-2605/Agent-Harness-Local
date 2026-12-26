// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Lựa chọn FPS có cấu hình tập trung ===
import { useId } from 'react';
import { FRAME_RATE_OPTIONS } from '../../config/appearance.config';
import type { FrameRate } from '../../config/appearance.config';
import { useTranslation } from '../../effects/useTranslation.effect';
// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Chỉ nhận preferences và callback qua props ===
interface FrameRateSettingsProps {value:FrameRate;disabled:boolean;onChange:(value:FrameRate)=>void;}
export function FrameRateSettings({value,disabled,onChange}:FrameRateSettingsProps){
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Nhãn duy nhất cho nhóm radio ===
  const id=useId(),t=useTranslation();
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Áp dụng ngay, giữ tốc độ/thời lượng animation ===
  return <fieldset className="appearance-fieldset appearance-section-divider" disabled={disabled} aria-describedby={`${id}-hint`}><legend>{t('Performance')}</legend><p className="appearance-description">{t('Frame rate limit')}</p><div className="frame-rate-options">{FRAME_RATE_OPTIONS.map(option=><label key={option.value} className="frame-rate-option"><span><input type="radio" name={`${id}-fps`} value={option.value} checked={value===option.value} onChange={()=>onChange(option.value)} /><strong>{option.value} FPS</strong></span><small>{t(option.label)}</small></label>)}</div><p id={`${id}-hint`} className="appearance-description">{t('Applies to Apex Local animations and frame-based rendering. Actual FPS depends on your display and system.')}</p></fieldset>;
}
