// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Portal chia sẻ đúng context và state với cửa sổ chính ===
import { useTranslation } from '../../effects/useTranslation.effect';
import { createPortal } from 'react-dom';
import type { ChatPageContext } from '../../config/chat.config';
import type { DetachedChatTarget } from '../../effects/useDetachedChatWindow.effect';
import { useDesktopWindowControls } from '../../effects/useDesktopWindowControls.effect';
import { TooltipLayer } from '../ui/TooltipLayer';
import { WindowControls } from './WindowControls';
import { ChatWindow } from './ChatWindow';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Container do effect quản lý vòng đời ===
interface DetachedChatWindowProps { target: DetachedChatTarget; context: ChatPageContext; }

export function DetachedChatWindow({ target, context }: DetachedChatWindowProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Ngôn ngữ giao diện dùng chung ===
  const t = useTranslation();
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Callback nhắm cửa sổ chat, không đóng nhầm app chính ===
  const controls = useDesktopWindowControls('chat');
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Xóa phiên ở cửa sổ chính không tạo lại phiên ngầm ===
  return createPortal(<>
    <TooltipLayer />
    {context.session ? <ChatWindow {...context} headingActions={controls.available && <WindowControls {...controls} />} /> : <><header className="chat-window-heading"><h1>{t("Chat deleted")}</h1>{controls.available && <WindowControls {...controls} />}</header><p className="detached-chat-empty">{t("This chat has been deleted.")}</p></>}
    {controls.error && <p className="chat-action-notice" role="alert">{controls.error}</p>}
  </>, target.container);
}
