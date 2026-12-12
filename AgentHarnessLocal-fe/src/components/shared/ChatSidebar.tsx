// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Nhận dữ liệu từ MainLayout, dùng dialog/menu chung cho mọi thay đổi ===
import { useTranslation } from '../../effects/useTranslation.effect';
import { useState } from 'react';
import { UI_LOCALE } from '../../config/ui.config';
import { CHAT_ARCHIVE_ENABLED, MAX_CHAT_TITLE_LENGTH } from '../../config/chat.config';
import type { ChatFolder, ChatSession } from '../../config/chat.config';
import { ActionMenu } from '../ui/ActionMenu';
import { EditValueDialog } from '../ui/EditValueDialog';
import { ConfirmDeleteDialog } from '../ui/ConfirmDeleteDialog';
import { Icon } from '../ui/Icon';
import { ChatSessionRow } from './ChatSessionRow';
import { ChatProjectRow } from './ChatProjectRow';
import { ChatSection } from './ChatSection';
import { SearchSessionsDialog } from './SearchSessionsDialog';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Các callback áp dụng dữ liệu qua useChatSessions.hook.ts ===
interface ChatSidebarProps {
  sessions: ChatSession[];
  folders: ChatFolder[];
  activeSessionId: string | null;
  createSession: (folderId?: string | null) => void;
  onCreateProject: () => void;
  onOpenProjectFolder: (projectId: string) => void;
  renameFolder: (id: string, title: string) => void;
  togglePin: (id: string) => void;
  renameSession: (id: string, title: string) => void;
  moveSession: (id: string, folderId: string | null) => void;
  selectSession: (id: string) => void;
  deleteSession: (id: string) => void;
  restoreSession: (id: string) => void;
}
interface EditRequest {
  title: string;
  label: string;
  initialValue: string;
  confirmLabel?: string;
  options?: { value: string; label: string }[];
  onSave: (value: string) => void;
}

export function ChatSidebar(props: ChatSidebarProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Ngôn ngữ giao diện dùng chung ===
  const t = useTranslation();
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Lọc tên và yêu cầu sửa; Hủy dialog không thay dữ liệu ===
  const [isSearching, setIsSearching] = useState(false);
  const [editor, setEditor] = useState<EditRequest | null>(null);
  const [sortByName, setSortByName] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<ChatSession | null>(null);

  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Danh sách panel độc lập với từ khóa trong dialog ===
  const visibleSessions = props.sessions.filter((session) => !session.archived);
  const archivedSessions = CHAT_ARCHIVE_ENABLED ? props.sessions.filter((session) => session.archived) : [];
  if (sortByName) visibleSessions.sort((left, right) => left.title.localeCompare(right.title, UI_LOCALE));
  const pinned = visibleSessions.filter((item) => item.pinned);
  const projects = props.folders.map((folder) => ({ folder, sessions: visibleSessions.filter((session) => session.folderId === folder.id) }));
  const folderOptions = [{ value: '', label: t("No project") }, ...props.folders.map((folder) => ({ value: folder.id, label: folder.title }))];
  const rowProps = { onSelect: props.selectSession, onPin: props.togglePin, onRename: handleRenameSession, onMove: handleMoveSession, onDelete: handleRequestDelete, onRestore: props.restoreSession };

  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Mỗi thay đổi thông tin mở EditValueDialog giữa màn hình ===
  function handleRenameProject(folder: ChatFolder) {
    setEditor({ title: t("Rename project"), label: t("Project name"), initialValue: folder.title, onSave: (value) => props.renameFolder(folder.id, value) });
  }

  function handleRenameSession(session: ChatSession) {
    setEditor({ title: t("Rename chat"), label: t("Chat name"), initialValue: session.title, onSave: (value) => props.renameSession(session.id, value) });
  }

  function handleMoveSession(session: ChatSession) {
    setEditor({ title: t("Move chat"), label: t("Project"), initialValue: session.folderId ?? '', options: folderOptions, onSave: (value) => props.moveSession(session.id, value || null) });
  }

  function handleRequestDelete(session: ChatSession) {
    setPendingDelete(session);
  }

  function handleCancelDelete() {
    setPendingDelete(null);
  }

  function handleConfirmDelete() {
    if (!pendingDelete) return;
    props.deleteSession(pendingDelete.id);
    setPendingDelete(null);
  }

  function handleConfirmEdit(value: string) {
    if (!editor) return;
    editor.onSave(value);
    setEditor(null);
  }

  function handleToggleSearch() {
    setIsSearching((value) => !value);
  }

  function handleCloseSearch() {
    setIsSearching(false);
  }

  function handleCloseEditor() {
    setEditor(null);
  }

  function handleSortRecent() {
    setSortByName(false);
  }

  function handleSortByName() {
    setSortByName(true);
  }

  function handleCreateSession() {
    props.createSession();
  }

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Tiêu đề cùng chuẩn chữ; danh sách cuộn, dialog ở top layer ===
  return (
    <>
      <div className="chat-panel-heading">
        <h1>{t("Chats")}</h1>
        <div className="chat-heading-actions">
          <ActionMenu label={t("Sort chats")} icon="sort" actions={[
            { label: t("Newest first"), icon: 'history', onClick: handleSortRecent },
            { label: t("Name A–Z"), icon: 'sort', onClick: handleSortByName },
          ]} />
          <button className="ui-icon-button" type="button" onClick={handleToggleSearch} aria-label={t("Search chats")} data-tooltip={t("Search chats")} aria-expanded={isSearching} aria-haspopup="dialog"><Icon name="search" /></button>
        </div>
      </div>
      <button className="chat-new-button ui-button-content" type="button" onClick={handleCreateSession}><Icon name="new-chat" />{t("New chat")}</button>
      <div className="chat-panel-scroll">
        <ChatSection title={t("Pinned")}>
          {pinned.map((session) => <ChatSessionRow key={session.id} session={session} active={props.activeSessionId === session.id} {...rowProps} />)}
        </ChatSection>
        <ChatSection title={t("Projects")} onAdd={props.onCreateProject} addLabel={t("Create project")} addIcon="folder-plus">
          {projects.map(({ folder, sessions }) => <ChatProjectRow key={folder.id} folder={folder} sessions={sessions} activeSessionId={props.activeSessionId} rowProps={rowProps} onCreateSession={props.createSession} onRename={handleRenameProject} onOpenFolder={props.onOpenProjectFolder} />)}
        </ChatSection>
        <ChatSection title={t("Recent")} onAdd={handleCreateSession} addLabel={t("New chat")} addIcon="new-chat">
          {visibleSessions.map((session) => <ChatSessionRow key={session.id} session={session} active={props.activeSessionId === session.id} {...rowProps} />)}
        </ChatSection>
        {archivedSessions.length > 0 && <ChatSection title={t("Archived")}>{archivedSessions.map((session) => <ChatSessionRow key={session.id} session={session} active={props.activeSessionId === session.id} {...rowProps} />)}</ChatSection>}
      </div>
      {editor && <EditValueDialog title={editor.title} label={editor.label} initialValue={editor.initialValue} confirmLabel={editor.confirmLabel} options={editor.options} maxLength={MAX_CHAT_TITLE_LENGTH} onConfirm={handleConfirmEdit} onClose={handleCloseEditor} />}
      {pendingDelete && <ConfirmDeleteDialog name={pendingDelete.title} onConfirm={handleConfirmDelete} onClose={handleCancelDelete} />}
      {isSearching && <SearchSessionsDialog sessions={visibleSessions} activeSessionId={props.activeSessionId} onSelect={props.selectSession} onClose={handleCloseSearch} />}
    </>
  );
}
