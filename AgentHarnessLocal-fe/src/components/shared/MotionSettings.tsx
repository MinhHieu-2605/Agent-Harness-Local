// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Motion độc lập với tốc độ khung hình ===
import { useId } from 'react';
import { MOTION_OPTIONS } from '../../config/appearance.config';
import type { UiMotion } from '../../config/appearance.config';
import { useTranslation } from '../../effects/useTranslation.effect';
// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Nhận cấu hình và callback qua props ===
interface MotionSettingsProps {value:UiMotion;disabled:boolean;onChange:(value:UiMotion)=>void;}
export function MotionSettings({value,disabled,onChange}:MotionSettingsProps){
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: ID riêng cho từng cửa sổ cài đặt ===
  const id=useId(),t=useTranslation();
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Chung style với lựa chọn FPS, chỉ lưu trường vừa đổi ===
  return <fieldset className="appearance-fieldset appearance-performance" disabled={disabled} aria-describedby={`${id}-motion-hint`}><legend>{t('Motion')}</legend><p className="appearance-description">{t('Animations for panels, menus, dialogs and screen changes.')}</p><div className="frame-rate-options motion-options">{MOTION_OPTIONS.map(option=><label key={option.value} className="frame-rate-option"><span><input type="radio" name={`${id}-motion`} value={option.value} checked={value===option.value} onChange={()=>onChange(option.value)} /><strong>{t(option.label)}</strong></span></label>)}</div><p id={`${id}-motion-hint`} className="appearance-description">{t('Uses reduced effects when your system requests less motion.')}</p></fieldset>;
}
