// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Kiểu dữ liệu và thành phần hiển thị nhận qua props ===
import { useTranslation } from '../../effects/useTranslation.effect';
import type { ComponentProps } from 'react';
import type { ChatFolder, ChatSession } from '../../config/chat.config';
import { ActionMenu } from '../ui/ActionMenu';
import { Icon } from '../ui/Icon';
import { ChatSessionRow } from './ChatSessionRow';
import { ChatSidebarTitle } from './ChatSidebarTitle';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Dòng dự án không tự lọc hoặc sửa dữ liệu nghiệp vụ ===
interface ChatProjectRowProps {
  folder: ChatFolder;
  sessions: ChatSession[];
  activeSessionId: string | null;
  rowProps: Omit<ComponentProps<typeof ChatSessionRow>, 'session' | 'active'>;
  onCreateSession: (folderId: string) => void;
  onDelete: (folder: ChatFolder) => void;
  onRename: (folder: ChatFolder) => void;
  onOpenFolder: (projectId: string) => void;
}

export function ChatProjectRow({ folder, sessions, activeSessionId, rowProps, onCreateSession, onRename, onDelete, onOpenFolder }: ChatProjectRowProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Ngôn ngữ giao diện dùng chung ===
  const t = useTranslation();
  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Trạng thái rỗng lấy từ danh sách đã nhóm ===
  const isEmpty = sessions.length === 0;

  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Chuyển yêu cầu lên nơi điều phối ===
  function handleCreateSession() {
    onCreateSession(folder.id);
  }

  function handleOpenFolder() {
    onOpenFolder(folder.id);
  }

  function handleRename() {
    onRename(folder);
  }

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Disclosure gốc; nút thao tác nằm ngoài summary ===
  return (
    <details className="chat-folder" open>
      <summary data-tooltip={folder.title}><Icon name="folder" className="folder-closed-icon" /><Icon name="folder-open" className="folder-open-icon" /><ChatSidebarTitle label={folder.title} /></summary>
      <div className="chat-folder-actions">
        <button className="ui-icon-button" type="button" onClick={handleCreateSession} aria-label={`${t('New chat in')} ${folder.title}`} data-tooltip={t("New chat")}><Icon name="new-chat" /></button>
        <ActionMenu label={`${t('Project actions')}: ${folder.title}`} actions={[
          { label: t("Open project folder"), icon: 'folder-open', onClick: handleOpenFolder },
          { label: t("Rename project"), icon: 'edit', onClick: handleRename },
          { label: t("Delete project"), icon: 'trash', danger: true, onClick: () => onDelete(folder) },
        ]} />
      </div>
      <div className="chat-folder-children">
        {isEmpty ? <p className="chat-folder-empty">{t("No chats yet")}</p> : sessions.map((session) => <ChatSessionRow key={session.id} session={session} active={activeSessionId === session.id} {...rowProps} />)}
      </div>
    </details>
  );
}
