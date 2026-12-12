// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Hai bộ chọn độc lập cho File và Folder ===
import { useTranslation } from '../../effects/useTranslation.effect';
import { useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import type { CodeFileSource, DirectorySelection } from '../../config/folder.config';
import { pickFile } from '../../effects/pickFile.effect';
import { FolderPicker } from './FolderPicker';
import { Icon } from '../ui/Icon';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Nguồn đọc thật được chuyển về core qua props ===
interface FileActionsProps {
  onOpenFile: (source: CodeFileSource) => void;
  onBrowserFiles: (files: File[]) => void;
  onOpenFolder: (selection: DirectorySelection) => void;
  hasFolder: boolean;
  isFolderOpen: boolean;
  onShowFolder: () => void;
  onFolderError: (message: string) => void;
}

export function FileActions({ onOpenFile, onBrowserFiles, onOpenFolder, onFolderError, hasFolder, isFolderOpen, onShowFolder }: FileActionsProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Ngôn ngữ giao diện dùng chung ===
  const t = useTranslation();
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Trạng thái picker không thay nội dung đang xem khi hủy ===
  const [isOpening, setIsOpening] = useState(false);
  const [error, setError] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Native ưu tiên; trình duyệt dùng File input ===
  async function handleOpenFile() {
    setIsOpening(true); setError('');
    try {
      const selected = await pickFile();
      if (selected === undefined) fileInputRef.current?.click();
      else if (selected) onOpenFile(selected);
    } catch { setError(t("Unable to open the file picker. Please try again.")); }
    finally { setIsOpening(false); }
  }
  function handleInputChange(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = '';
    if (files.length) onBrowserFiles(files);
  }
  function handleDismissError() { setError(''); }

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: File mở Code; Folder giữ luồng dự án hiện tại ===
  return <nav className="file-actions" aria-label={t("Open files and folders")}>
    <button className="file-action" type="button" onClick={handleOpenFile} disabled={isOpening} aria-busy={isOpening}>{t("File")}</button>
    {hasFolder ? <button className="file-action" type="button" onClick={onShowFolder} aria-expanded={isFolderOpen} aria-controls="folder-window" data-tooltip={t("Show file tree")}>{t("Folder")}</button> : <FolderPicker onSelect={onOpenFolder} onError={onFolderError} />}
    <input ref={fileInputRef} type="file" multiple hidden aria-label={t("Choose file")} onChange={handleInputChange} />
    {error && <span className="chat-action-notice" role="alert">{error}<button className="ui-icon-button" type="button" onClick={handleDismissError} aria-label={t("Dismiss notification")}><Icon name="close" /></button></span>}
  </nav>;
}
