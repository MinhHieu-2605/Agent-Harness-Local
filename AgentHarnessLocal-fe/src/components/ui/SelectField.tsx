// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Sự kiện biểu mẫu và icon từ UI dùng chung ===
import type { ChangeEvent } from 'react';
import { Icon } from './Icon';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Select dùng lại cho mọi cửa sổ, khoảng cách lấy từ token chung ===
interface SelectOptionProps {
  value: string;
  label: string;
}

interface SelectFieldProps {
  id: string;
  value: string;
  options: SelectOptionProps[];
  onChange: (value: string) => void;
  autoFocus?: boolean;
  label?: string;
  disabled?: boolean;
  title?: string;
}

function SelectOption({ value, label }: SelectOptionProps) {
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Một lựa chọn thuần hiển thị ===
  return <option value={value}>{label}</option>;
}

export function SelectField({ id, value, options, onChange, autoFocus = false, label, disabled = false, title }: SelectFieldProps) {
  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Chuyển giá trị được chọn về component cha ===
  function handleChange(event: ChangeEvent<HTMLSelectElement>) {
    onChange(event.target.value);
  }

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Giữ select gốc cho bàn phím, tự đặt icon cách mép 12px ===
  return (
    <span className="ui-select">
      <select className="ui-input" id={id} value={value} onChange={handleChange} autoFocus={autoFocus} aria-label={label} disabled={disabled} data-tooltip={title}>
        {options.map((option) => <SelectOption key={option.value} value={option.value} label={option.label} />)}
      </select>
      <Icon name="chevron" className="ui-select-chevron" />
    </span>
  );
}
