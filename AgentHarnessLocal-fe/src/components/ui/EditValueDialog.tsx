// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Dialog dùng chung; vòng đời DOM tại effects/useModalDialog.effect.ts ===
import { useTranslation } from '../../effects/useTranslation.effect';
import { useId, useState } from 'react';
import type { ChangeEvent, FormEvent, SyntheticEvent } from 'react';
import { UI_LOCALE } from '../../config/ui.config';
import { useModalDialog } from '../../effects/useModalDialog.effect';
import { Icon } from './Icon';
import { SelectField } from './SelectField';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Props cho tạo dự án, đổi tên hoặc chọn dự án ===
interface EditValueDialogProps {
  title: string;
  label: string;
  initialValue: string;
  confirmLabel?: string;
  maxLength?: number;
  busy?: boolean;
  error?: string;
  options?: { value: string; label: string }[];
  onConfirm: (value: string) => void;
  onClose: () => void;
}

export function EditValueDialog({ title, label, initialValue, confirmLabel = 'Save', maxLength, options, busy = false, error, onConfirm, onClose }: EditValueDialogProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Ngôn ngữ giao diện dùng chung ===
  const t = useTranslation();
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Chỉ lưu bản nháp cho đến khi xác nhận ===
  const [value, setValue] = useState(initialValue);
  const [submitted, setSubmitted] = useState(false);
  const fieldId = useId();
  const dialogRef = useModalDialog();

  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Select cho phép mục Không thuộc dự án với giá trị rỗng ===
  const invalid = !options && !value.trim();
  const showError = submitted && invalid;

  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Chặn tên trống trước khi gửi callback về bên gọi ===
  function handleCancel(event: SyntheticEvent<HTMLDialogElement>) {
    event.preventDefault();
    if (!busy) onClose();
  }

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    setValue(event.target.value);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
    if (invalid || busy) return;
    onConfirm(value.trim());
  }

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Focus/ESC do dialog gốc xử lý, Hủy không thay dữ liệu ===
  return (
    <dialog ref={dialogRef} className="ui-dialog" aria-labelledby={`${fieldId}-title`} onCancel={handleCancel}>
      <form onSubmit={handleSubmit} noValidate>
        <header className="ui-dialog-heading">
          <h2 id={`${fieldId}-title`}>{t(title)}</h2>
          <button type="button" className="ui-icon-button" onClick={onClose} disabled={busy} aria-label={t("Close dialog")}><Icon name="close" /></button>
        </header>
        <div className="ui-dialog-body">
          <label className={`ui-field${showError ? ' is-invalid' : ''}`} htmlFor={fieldId}>
            <span>{t(label)}</span>
            {options ? <SelectField id={fieldId} value={value} options={options} onChange={setValue} autoFocus /> : <input className="ui-input" id={fieldId} value={value} maxLength={maxLength} onChange={handleChange} disabled={busy} autoFocus aria-invalid={showError} aria-describedby={showError ? `${fieldId}-error` : undefined} />}
          </label>
          {showError && <p className="ui-field-error" id={`${fieldId}-error`} role="alert">{t('Please enter')} {t(label).toLocaleLowerCase(UI_LOCALE)}.</p>}
          {error && <p className="ui-field-error" role="alert">{t(error)}</p>}
        </div>
        <footer className="ui-dialog-footer">
          <button className="ui-button" type="button" onClick={onClose} disabled={busy}>{t("Cancel")}</button>
          <button className="ui-button ui-button-primary" type="submit" disabled={busy}>{t(confirmLabel)}</button>
        </footer>
      </form>
    </dialog>
  );
}
