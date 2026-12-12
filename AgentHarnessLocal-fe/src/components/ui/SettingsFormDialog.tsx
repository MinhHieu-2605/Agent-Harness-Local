// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Khung form con dùng cùng modal, focus và motion của ứng dụng ===
import {useId} from 'react';
import type {FormEvent,ReactNode} from 'react';
import {useModalDialog} from '../../effects/useModalDialog.effect';
import {useTranslation} from '../../effects/useTranslation.effect';
import {Icon} from './Icon';
// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Nội dung và hành động nhận qua props ===
interface Props {title:string;busy:boolean;submitDisabled?:boolean;error?:string;children:ReactNode;onClose:()=>void;onSubmit:(event:FormEvent<HTMLFormElement>)=>void;}
export function SettingsFormDialog({title,busy,submitDisabled=false,error,children,onClose,onSubmit}:Props){
 // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Nhãn modal duy nhất và vòng đời có cleanup ===
 const ref=useModalDialog(),id=useId(),t=useTranslation();
 // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Không lưu nếu Hủy, Escape hoặc đóng cửa sổ ===
 return <dialog ref={ref} className="ui-dialog models-dialog" aria-labelledby={id} onCancel={event=>{event.preventDefault();if(!busy)onClose();}}>
  <form onSubmit={onSubmit}><header className="ui-dialog-heading"><h2 id={id}>{t(title)}</h2><button type="button" className="ui-icon-button" aria-label={t('Close dialog')} disabled={busy} onClick={onClose}><Icon name="close" /></button></header>
   <fieldset className="ui-dialog-body models-dialog-fields" disabled={busy}>{children}</fieldset>
   {error&&<p className="ui-field-error" role="alert">{t(error)}</p>}
   <footer className="ui-dialog-footer"><button type="button" className="ui-button" disabled={busy} onClick={onClose}>{t('Cancel')}</button><button type="submit" className="ui-button ui-button-primary" disabled={busy||submitDisabled}>{t(busy?'Saving…':'Save')}</button></footer>
  </form>
 </dialog>;
}
