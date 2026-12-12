// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Menu nhận dữ liệu và callback, dùng dialog chung ===
import { useTranslation } from '../../effects/useTranslation.effect';
import { useState } from 'react';
import type { ChatFolder, ChatSession } from '../../config/chat.config';
import { CHAT_ARCHIVE_ENABLED, MAX_CHAT_TITLE_LENGTH } from '../../config/chat.config';
import { formatChat } from '../../core/utils/formatChat.util';
import { copyText } from '../../effects/copyText.effect';
import { Icon } from '../ui/Icon';
import { ActionMenu } from '../ui/ActionMenu';
import type { MenuAction } from '../ui/ActionMenu';
import { EditValueDialog } from '../ui/EditValueDialog';
import { ConfirmDeleteDialog } from '../ui/ConfirmDeleteDialog';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Tất cả thay đổi phiên được chuyển về core ===
interface ChatActionsProps {
  session: ChatSession;
  folders: ChatFolder[];
  onRename: (id: string, title: string) => void;
  onPin: (id: string) => void;
  onBranch: (id: string) => void;
  onArchive: (id: string) => void;
  onDelete: (id: string) => void;
  onMove: (id: string, projectId: string | null) => void;
  onOpenWindow: (id: string) => void;
}

export function ChatActions({ session, folders, onRename, onPin, onBranch, onArchive, onDelete, onMove, onOpenWindow }: ChatActionsProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Ngôn ngữ giao diện dùng chung ===
  const t = useTranslation();
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Hủy dialog không ghi dữ liệu ===
  const [dialog, setDialog] = useState<'rename' | 'delete' | null>(null);
  const [notice, setNotice] = useState('');

  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Nhóm dự án thật và menu con sao chép ===
  const project = folders.find((item) => item.id === session.folderId);
  const projectActions: MenuAction[] = folders.map((folder) => ({ id: folder.id, label: folder.title, icon: 'folder', selected: folder.id === session.folderId, onClick: () => onMove(session.id, folder.id) }));
  const actions: MenuAction[] = [
    { label: t("Rename"), shortcut: 'R', icon: 'edit', onClick: handleRename },
    { label: session.pinned ? t("Unpin chat") : t("Pin chat"), shortcut: 'P', icon: 'pin', onClick: handlePin },
    { label: t("Branch from chat"), icon: 'branch', onClick: handleBranch },
    { label: t("Copy"), icon: 'copy', children: [{ label: t("Plain text"), icon: 'file', onClick: handleCopyText }, { label: t("Markdown"), icon: 'file', onClick: handleCopyMarkdown }] },
    { label: t("Open in new window"), shortcut: 'W', icon: 'window', onClick: handleOpenWindow },
    ...(CHAT_ARCHIVE_ENABLED ? [{ label: t("Archive"), icon: 'archive' as const, shortcut: 'A', onClick: handleArchive }] : []),
    { label: t("Delete chat"), icon: 'trash', danger: true, onClick: handleDelete },
    { label: t("Move to project"), group: project?.title ?? t("Projects"), icon: 'folder', children: projectActions.length ? projectActions : [{ label: t("No projects yet"), icon: 'folder', disabled: true }] },
  ];
  if (project) actions.push({ label: t("Remove from project"), icon: 'folder-minus', onClick: handleRemoveFromProject });

  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Chỉ gửi yêu cầu dữ liệu sau xác nhận ===
  function handleRename() { setDialog('rename'); }
  function handleDelete() { setDialog('delete'); }
  function handleClose() { setDialog(null); }
  function handleSave(title: string) { onRename(session.id, title); setDialog(null); }
  function handleConfirmDelete() { onDelete(session.id); setDialog(null); }
  function handlePin() { onPin(session.id); }
  function handleBranch() { onBranch(session.id); }
  function handleArchive() { onArchive(session.id); }
  function handleOpenWindow() { onOpenWindow(session.id); }
  function handleRemoveFromProject() { onMove(session.id, null); }
  function handleDismissNotice() { setNotice(''); }
  async function handleCopyText() { await handleCopy(false); }
  async function handleCopyMarkdown() { await handleCopy(true); }
  async function handleCopy(markdown: boolean) {
    try { await copyText(formatChat(session, markdown)); setNotice(t("Chat copied.")); }
    catch { setNotice(t("Could not copy the chat. Please try again.")); }
  }

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Menu có phân cách và dialog đúng phiên ===
  return <>
    <ActionMenu label={t("Chat actions")} menuClassName="chat-actions-menu" actions={actions} />
    {notice && <span className="chat-action-notice" role="status">{notice}<button className="ui-icon-button" type="button" onClick={handleDismissNotice} aria-label={t("Dismiss notification")}><Icon name="close" /></button></span>}
    {dialog === 'rename' && <EditValueDialog title={t("Rename chat")} label={t("Chat name")} initialValue={session.title} maxLength={MAX_CHAT_TITLE_LENGTH} onConfirm={handleSave} onClose={handleClose} />}
    {dialog === 'delete' && <ConfirmDeleteDialog name={session.title} onConfirm={handleConfirmDelete} onClose={handleClose} />}
  </>;
}
