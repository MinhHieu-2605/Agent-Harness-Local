// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Modal và focus dùng chung ===
import { useTranslation } from '../../effects/useTranslation.effect';
import { useId } from 'react';
import type { SyntheticEvent } from 'react';
import { useModalDialog } from '../../effects/useModalDialog.effect';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Chỉ bỏ bản nháp sau xác nhận rõ ràng ===
interface ConfirmDiscardDialogProps { name: string; onConfirm: () => void; onClose: () => void; }

export function ConfirmDiscardDialog({ name, onConfirm, onClose }: ConfirmDiscardDialogProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Ngôn ngữ giao diện dùng chung ===
  const t = useTranslation();
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Dialog không tự thay đổi dữ liệu file ===
  const titleId = useId();
  const dialogRef = useModalDialog();
  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Escape giữ nguyên bản sửa ===
  function handleCancel(event: SyntheticEvent<HTMLDialogElement>) { event.preventDefault(); onClose(); }
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Cancel mặc định, không thêm thông báo thường trực trong Code ===
  return <dialog ref={dialogRef} className="ui-dialog" aria-labelledby={titleId} onCancel={handleCancel}>
    <header className="ui-dialog-heading"><h2 id={titleId}>{t("Unsaved changes")}</h2></header>
    <div className="ui-dialog-body ui-dialog-description"><p>{t('Discard changes to')} “{name}”?</p></div>
    <footer className="ui-dialog-footer"><button className="ui-button" type="button" onClick={onClose} data-dialog-initial-focus>{t("Cancel")}</button><button className="ui-button ui-button-danger" type="button" onClick={onConfirm}>{t("Discard changes")}</button></footer>
  </dialog>;
}
