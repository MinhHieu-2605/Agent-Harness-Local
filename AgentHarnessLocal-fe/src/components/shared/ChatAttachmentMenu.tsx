// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Bộ chọn file/thư mục gốc và menu dùng chung ===
import { useTranslation } from '../../effects/useTranslation.effect';
import { useRef } from 'react';
import type { ChangeEvent } from 'react';
import type { ChatAttachmentKind } from '../../config/chat.config';
import { ActionMenu } from '../ui/ActionMenu';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: File chỉ được đính kèm cục bộ, không tự gửi lên server ===
interface ChatAttachmentMenuProps { variant?: 'composer' | 'topbar'; onAdd: (files: File[], kind: ChatAttachmentKind) => void; }
const DIRECTORY_ATTRIBUTES = { webkitdirectory: '' } as const;

export function ChatAttachmentMenu({ onAdd, variant = 'composer' }: ChatAttachmentMenuProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Ngôn ngữ giao diện dùng chung ===
  const t = useTranslation();
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Hai input để không trộn chọn tệp với chọn thư mục ===
  const filesRef = useRef<HTMLInputElement>(null);
  const folderRef = useRef<HTMLInputElement>(null);

  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Mở bộ chọn rồi chuyển File thật về core qua props ===
  function handleChooseFiles() { filesRef.current?.click(); }
  function handleChooseFolder() { folderRef.current?.click(); }
  function handleFilesChange(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = '';
    if (files.length) onAdd(files, 'file');
  }
  function handleFolderChange(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = '';
    if (files.length) onAdd(files, 'folder');
  }

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Nút cộng cạnh menu quyền, không thêm mũi tên mở rộng ===
  return <>
    {variant === 'topbar' ? <nav className="file-actions" aria-label={t('Add attachments')}>
      <button type="button" className="file-action" onClick={handleChooseFiles} data-tooltip={t('Upload files')}>{t('File')}</button>
      <button type="button" className="file-action" onClick={handleChooseFolder} data-tooltip={t('Upload folder')}>{t('Folder')}</button>
    </nav> : <ActionMenu className="chat-attachment-trigger" label={t("Add attachments")} icon="plus" actions={[
      { label: t("Upload files"), icon: 'file', onClick: handleChooseFiles },
      { label: t("Upload folder"), icon: 'folder', onClick: handleChooseFolder },
    ]} />}
    <input ref={filesRef} type="file" multiple hidden aria-label={t("Upload files")} onChange={handleFilesChange} />
    <input ref={folderRef} type="file" multiple hidden aria-label={t("Upload folder")} onChange={handleFolderChange} {...DIRECTORY_ATTRIBUTES} />
  </>;
}
