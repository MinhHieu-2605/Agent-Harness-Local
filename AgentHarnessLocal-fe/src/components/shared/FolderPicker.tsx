// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Bộ chọn DOM tách tại effects; dữ liệu trả về qua props ===
import { useTranslation } from '../../effects/useTranslation.effect';
import { useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import type { DirectorySelection } from '../../config/folder.config';
import { directorySelectionFromFiles } from '../../core/utils/buildFileTree.util';
import { pickDirectory } from '../../effects/pickDirectory.effect';
import { Icon } from '../ui/Icon';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Dùng chung cho thanh File/Folder và cửa sổ cây ===
interface FolderPickerProps {
  onSelect: (selection: DirectorySelection) => void;
  onError: (message: string) => void;
  iconOnly?: boolean;
  buttonLabel?: string;
  buttonClassName?: string;
}
const DIRECTORY_ATTRIBUTES = { webkitdirectory: '' } as const;
const OPEN_ERROR = 'Unable to open the folder. Check its permissions and try again.';

export function FolderPicker({ onSelect, onError, iconOnly = false, buttonLabel, buttonClassName }: FolderPickerProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Ngôn ngữ giao diện dùng chung ===
  const t = useTranslation();
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Chặn mở lặp khi đang đọc danh sách thư mục ===
  const [isOpening, setIsOpening] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Nhãn và kiểu nút theo vị trí sử dụng ===
  const label = isOpening ? t("Opening folder…") : buttonLabel ?? (iconOnly ? t("Open another folder") : t("Folder"));
  const buttonClass = buttonClassName ?? (iconOnly ? 'ui-icon-button' : 'file-action');

  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Ưu tiên picker trực tiếp; hủy không đổi cây hiện tại ===
  async function handleOpenFolder() {
    setIsOpening(true);
    try {
      const selection = await pickDirectory();
      if (selection === undefined) inputRef.current?.click();
      else if (selection) onSelect(selection);
    } catch {
      onError(OPEN_ERROR);
    } finally {
      setIsOpening(false);
    }
  }

  function handleInputChange(event: ChangeEvent<HTMLInputElement>) {
    const selection = directorySelectionFromFiles(Array.from(event.currentTarget.files ?? []));
    event.currentTarget.value = '';
    if (selection) onSelect(selection);
  }

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Input chỉ là đường dự phòng, không gửi file lên server ===
  return (
    <>
      <button type="button" className={buttonClass} onClick={handleOpenFolder} disabled={isOpening} aria-label={label} data-tooltip={label} aria-busy={isOpening}>
        {iconOnly ? <Icon name="folder-plus" /> : label}
      </button>
      <input ref={inputRef} type="file" multiple hidden aria-label={t("Choose folder")} onChange={handleInputChange} {...DIRECTORY_ATTRIBUTES} />
    </>
  );
}
