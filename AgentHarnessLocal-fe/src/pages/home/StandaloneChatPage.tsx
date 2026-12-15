// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Cửa sổ native riêng dùng cùng phiên lưu bởi Rust ===
import { useState } from 'react';
import { useProjectSourcePreview } from '../../core/hooks/useProjectSourcePreview.hook';
import {useChatDeletionUndo} from '../../core/hooks/useChatDeletionUndo.hook';
import { useChatSessions } from '../../core/hooks/useChatSessions.hook';
import { useDesktopWindowControls } from '../../effects/useDesktopWindowControls.effect';
import { ChatWindow } from '../../components/shared/ChatWindow';
import { WindowControls } from '../../components/shared/WindowControls';
import { useTranslation } from '../../effects/useTranslation.effect';
import { TooltipLayer } from '../../components/ui/TooltipLayer';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: ID đến từ cửa sổ do native tạo ===
interface StandaloneChatPageProps { sessionId: string; }
export function StandaloneChatPage({ sessionId }: StandaloneChatPageProps) {
  // === [TẦNG 3 - BỐI CẢNH HỆ THỐNG & STORE]: Chỉ hydrate phiên được yêu cầu ===
  const chat = useChatSessions(sessionId);
  const controls = useDesktopWindowControls('chat');
  const t = useTranslation();
  const context = chat.sessionContext(chat.activeSessionId);
  const undo = useChatDeletionUndo(context);
  const source = useProjectSourcePreview(context.session?.id);

  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Lỗi điều hướng của cửa sổ riêng ===
  const [navigationError, setNavigationError] = useState('');

  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Mở cài đặt model và lưu bản sao phiên ===
  function manageModels(focusColab = false) {
    void window.desktop?.openModelSettings?.(focusColab).catch(() => setNavigationError('Could not open model settings.'));
  }

  function saveAsNewSession() { void chat.saveAsNewSession(); }

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Không dựng sidebar hay cây dự án thứ hai ===
  return <div className="detached-chat-root"><TooltipLayer />
    {navigationError&&<p className="chat-action-notice" role="alert">{t(navigationError)}</p>}
    {chat.storageError && <p className="chat-action-notice" role="alert">{chat.storageError}{chat.conflictSessionIds.length > 0 && <button className="ui-button" type="button" onClick={saveAsNewSession}>{t("Save as new chat")}</button>}</p>}
    {chat.storageLoading || context.loading ? <p className="code-view-message" role="status">{t("Loading chat…")}</p> : context.session ? <ChatWindow {...context} undo={undo} onOpenProjectSource={source.open} sourcePreview={source.file} onCloseSourcePreview={source.close} onManageModels={manageModels} onReconnectModel={() => manageModels(true)} headingActions={<WindowControls {...controls} />} /> : <><header className="chat-window-heading"><h1>{t("Chat deleted")}</h1><WindowControls {...controls} /></header><p className="code-view-message">{t("This chat has been deleted.")}</p></>}
  </div>;
}
