// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Dialog native và icon dùng chung ===
import { useTranslation } from '../../effects/useTranslation.effect';
import { useId } from 'react';
import type { SyntheticEvent } from 'react';
import { useModalDialog } from '../../effects/useModalDialog.effect';
import { Icon } from './Icon';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Không thay dữ liệu cho đến khi callback xác nhận được gọi ===
interface ConfirmDeleteDialogProps {
  name: string;
  onConfirm: () => void;
  onClose: () => void;
}

export function ConfirmDeleteDialog({ name, onConfirm, onClose }: ConfirmDeleteDialogProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Ngôn ngữ giao diện dùng chung ===
  const t = useTranslation();
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: ID trợ năng và vòng đời modal ===
  const titleId = useId();
  const descriptionId = useId();
  const dialogRef = useModalDialog();

  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Escape và nút đóng cùng hủy yêu cầu ===
  function handleCancel(event: SyntheticEvent<HTMLDialogElement>) {
    event.preventDefault();
    onClose();
  }

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Focus ban đầu ở Hủy; nút Xóa phải được xác nhận rõ ràng ===
  return (
    <dialog ref={dialogRef} className="ui-dialog" role="alertdialog" aria-labelledby={titleId} aria-describedby={descriptionId} onCancel={handleCancel}>
      <header className="ui-dialog-heading">
        <h2 id={titleId}>{t("Delete chat?")}</h2>
        <button className="ui-icon-button" type="button" onClick={onClose} aria-label={t("Close dialog")}><Icon name="close" /></button>
      </header>
      <div className="ui-dialog-body ui-dialog-description" id={descriptionId}>
        <p>{t('Are you sure you want to delete')} “{name}”?</p>
        <p>{t("This action cannot be undone.")}</p>
      </div>
      <footer className="ui-dialog-footer">
        <button className="ui-button" type="button" onClick={onClose} data-dialog-initial-focus>{t("Cancel")}</button>
        <button className="ui-button ui-button-danger" type="button" onClick={onConfirm}><Icon name="trash" />{t("Delete chat")}</button>
      </footer>
    </dialog>
  );
}
