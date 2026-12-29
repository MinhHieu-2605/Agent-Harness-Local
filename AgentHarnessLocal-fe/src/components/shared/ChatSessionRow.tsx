// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Props từ ChatSidebar, menu dùng chung từ components/ui ===
import { useTranslation } from '../../effects/useTranslation.effect';
import type { ChatSession } from '../../config/chat.config';
import { Icon } from '../ui/Icon';
import { ActionMenu } from '../ui/ActionMenu';
import { ChatSidebarTitle } from './ChatSidebarTitle';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Đổi tên/chuyển dự án yêu cầu mở dialog tại ChatSidebar ===
interface ChatSessionRowProps {
  session: ChatSession;
  active: boolean;
  runningSessionIds?: ReadonlySet<string>;
  selectedSessionIds?: ReadonlySet<string>;
  onToggleSelection?: (id: string) => void;
  onSelect: (id: string) => void;
  onPin: (id: string) => void;
  onRename: (session: ChatSession) => void;
  onMove: (session: ChatSession) => void;
  onDelete: (session: ChatSession) => void;
  onRestore?: (id: string) => void;
}

export function ChatSessionRow({ session, active, runningSessionIds, selectedSessionIds, onToggleSelection, onSelect, onPin, onRename, onMove, onDelete, onRestore }: ChatSessionRowProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Ngôn ngữ giao diện dùng chung ===
  const t = useTranslation();
  const displayTitle = session.title === 'New chat' && session.titleMode !== 'custom' ? t('New chat') : session.title;
  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Dòng chỉ chuyển yêu cầu qua callback ===
  function handleSelect() { if (session.archived) onRestore?.(session.id); onSelect(session.id); }
  function handleRestore() { onRestore?.(session.id); }
  function handlePin() { onPin(session.id); }
  function handleRename() { onRename(session); }
  function handleMove() { onMove(session); }
  function handleDelete() { onDelete(session); }

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Không xử lý sự kiện ngay trong JSX ===
  return (
    <div className={`chat-session-row${active ? ' is-active' : ''}`} data-selection-id={onToggleSelection ? session.id : undefined}>
      {onToggleSelection && <input className="ui-checkbox chat-session-checkbox" type="checkbox" data-selection-target
        checked={selectedSessionIds?.has(session.id) ?? false} aria-label={t('Select chat: {name}').replace('{name}', displayTitle)}
        onChange={() => onToggleSelection(session.id)} />}
      <button type="button" className="chat-session-name" data-selection-target={onToggleSelection ? true : undefined} data-tooltip={displayTitle} onClick={onToggleSelection ? () => onToggleSelection(session.id) : handleSelect} aria-current={active ? 'true' : undefined}><ChatSidebarTitle label={displayTitle} /></button>
      {runningSessionIds?.has(session.id) && <span className="chat-session-running" role="img"
        aria-label={t('AI is running')} data-tooltip={t('AI is running')}><Icon name="chat-running" /></span>}
      {!onToggleSelection && <ActionMenu className="chat-row-menu-trigger" label={`${t('Actions')}: ${displayTitle}`} actions={[
        ...(session.archived ? [{ label: t("Restore chat"), icon: 'restore' as const, onClick: handleRestore }] : [{ label: session.pinned ? t("Unpin") : t("Pin chat"), icon: 'pin' as const, onClick: handlePin }]),
        { label: t("Rename"), icon: 'edit', onClick: handleRename },
        { label: t("Move to project"), icon: 'folder', onClick: handleMove },
        { label: t("Delete chat"), icon: 'trash', onClick: handleDelete, danger: true },
      ]} />}
    </div>
  );
}
