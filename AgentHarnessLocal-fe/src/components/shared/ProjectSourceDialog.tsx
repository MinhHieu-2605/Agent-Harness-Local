// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Hiển thị tệp bằng trình xem code hiện có ===
import { useId } from 'react';
import type { SyntheticEvent } from 'react';
import type { OpenCodeFile } from '../../config/folder.config';
import { useModalDialog } from '../../effects/useModalDialog.effect';
import { useTranslation } from '../../effects/useTranslation.effect';
import { CodeDocument } from './CodeWindow';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Tệp và trạng thái tải do cửa sổ cha cung cấp ===
interface Props { file: OpenCodeFile; onClose: () => void; }

export function ProjectSourceDialog({ file, onClose }: Props) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Giữ focus và tham chiếu hộp thoại ===
  const t = useTranslation();
  const titleId = useId();
  const dialogRef = useModalDialog();

  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Đóng hộp thoại qua state của cửa sổ cha ===
  function handleCancel(event: SyntheticEvent<HTMLDialogElement>) {
    event.preventDefault();
    onClose();
  }

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Khung chỉ đọc và dòng nguồn ===
  return <dialog ref={dialogRef} className="ui-dialog project-source-dialog" aria-labelledby={titleId} onCancel={handleCancel}>
    <div className="project-source-dialog-content">
      <header className="ui-dialog-heading">
        <h2 id={titleId}>{file.path}{file.citation && `:${file.citation.line}`}</h2>
        <button className="ui-button" type="button" onClick={onClose} data-dialog-initial-focus>{t('Close')}</button>
      </header>
      <CodeDocument file={file} active mode="view" readOnly />
    </div>
  </dialog>;
}
