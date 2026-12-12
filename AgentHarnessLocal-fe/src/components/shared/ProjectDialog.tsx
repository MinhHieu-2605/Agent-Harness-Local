// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Form bản nháp; bộ chọn và dialog dùng cùng UI chung ===
import { useTranslation } from '../../effects/useTranslation.effect';
import { useId, useState } from 'react';
import type { ChangeEvent, FormEvent, SyntheticEvent } from 'react';
import { MAX_CHAT_TITLE_LENGTH } from '../../config/chat.config';
import type { DirectorySelection } from '../../config/folder.config';
import { useModalDialog } from '../../effects/useModalDialog.effect';
import { Icon } from '../ui/Icon';
import { FolderPicker } from './FolderPicker';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Cả hai điểm vào dùng cùng dữ liệu xác nhận ===
interface ProjectDialogProps {
  initialDirectory: DirectorySelection | null;
  onConfirm: (title: string, directory: DirectorySelection) => void;
  onClose: () => void;
}

export function ProjectDialog({ initialDirectory, onConfirm, onClose }: ProjectDialogProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Ngôn ngữ giao diện dùng chung ===
  const t = useTranslation();
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Hủy sẽ bỏ bản nháp, không tạo dự án hoặc thay cây ===
  const [title, setTitle] = useState('');
  const [directory, setDirectory] = useState(initialDirectory);
  const [submitted, setSubmitted] = useState(false);
  const [pickerError, setPickerError] = useState<string | null>(null);
  const fieldId = useId();
  const dialogRef = useModalDialog();

  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Hai trường đều bắt buộc trước khi xác nhận ===
  const isTitleInvalid = submitted && !title.trim();
  const isDirectoryInvalid = submitted && !directory;
  const directoryName = directory?.name ?? t("No folder selected");

  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Chỉ chuyển dữ liệu khi người dùng bấm Tạo dự án ===
  function handleTitleChange(event: ChangeEvent<HTMLInputElement>) {
    setTitle(event.target.value);
  }

  function handleSelectDirectory(selection: DirectorySelection) {
    setDirectory(selection);
    setPickerError(null);
  }

  function handlePickerError(message: string) {
    setPickerError(message);
  }

  function handleCancel(event: SyntheticEvent<HTMLDialogElement>) {
    event.preventDefault();
    onClose();
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
    if (!title.trim() || !directory) return;
    onConfirm(title.trim(), directory);
  }

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Tên dự án và thư mục nằm trong cùng một cửa sổ ===
  return (
    <dialog ref={dialogRef} className="ui-dialog" aria-labelledby={`${fieldId}-title`} onCancel={handleCancel}>
      <form onSubmit={handleSubmit} noValidate>
        <header className="ui-dialog-heading">
          <h2 id={`${fieldId}-title`}>{t("Create project")}</h2>
          <button className="ui-icon-button" type="button" onClick={onClose} aria-label={t("Close dialog")}><Icon name="close" /></button>
        </header>
        <div className="ui-dialog-body project-dialog-fields">
          <div>
            <label className={`ui-field${isTitleInvalid ? ' is-invalid' : ''}`} htmlFor={fieldId}>
              <span>{t("Project name")}</span>
              <input className="ui-input" id={fieldId} name="projectTitle" value={title} onChange={handleTitleChange} maxLength={MAX_CHAT_TITLE_LENGTH} autoFocus aria-invalid={isTitleInvalid} aria-describedby={isTitleInvalid ? `${fieldId}-name-error` : undefined} />
            </label>
            {isTitleInvalid && <p className="ui-field-error" id={`${fieldId}-name-error`} role="alert">{t("Enter a project name.")}</p>}
          </div>
          <div className={`ui-field${isDirectoryInvalid ? ' is-invalid' : ''}`} role="group" aria-labelledby={`${fieldId}-directory`} aria-describedby={isDirectoryInvalid ? `${fieldId}-directory-error` : undefined}>
            <span id={`${fieldId}-directory`}>{t("Project folder")}</span>
            <div className="project-folder-control">
              <span className="project-folder-name" data-tooltip={directoryName}><Icon name="folder" /><span>{directoryName}</span></span>
              <FolderPicker onSelect={handleSelectDirectory} onError={handlePickerError} buttonLabel={t("Choose folder")} buttonClassName="ui-button" />
            </div>
            {isDirectoryInvalid && <p className="ui-field-error" id={`${fieldId}-directory-error`} role="alert">{t("Choose a project folder.")}</p>}
          </div>
          {pickerError && <p className="ui-field-error" role="alert">{pickerError}</p>}
        </div>
        <footer className="ui-dialog-footer">
          <button className="ui-button" type="button" onClick={onClose}>{t("Cancel")}</button>
          <button className="ui-button ui-button-primary" type="submit">{t("Create project")}</button>
        </footer>
      </form>
    </dialog>
  );
}
