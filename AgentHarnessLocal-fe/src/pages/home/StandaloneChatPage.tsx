import {useState} from 'react';
// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Cửa sổ native riêng dùng cùng phiên lưu bởi Rust ===
import { useTranslation } from '../../effects/useTranslation.effect';
import {useChatDeletionUndo} from '../../core/hooks/useChatDeletionUndo.hook';
import { useChatSessions } from '../../core/hooks/useChatSessions.hook';
import { useDesktopWindowControls } from '../../effects/useDesktopWindowControls.effect';
import { ChatWindow } from '../../components/shared/ChatWindow';
import { WindowControls } from '../../components/shared/WindowControls';
import { TooltipLayer } from '../../components/ui/TooltipLayer';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: ID đến từ cửa sổ do native tạo ===
interface StandaloneChatPageProps { sessionId: string; }
export function StandaloneChatPage({ sessionId }: StandaloneChatPageProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Ngôn ngữ giao diện dùng chung ===
  const t = useTranslation();
  const [navigationError,setNavigationError]=useState('');
  function manageModels(){void window.desktop?.openModelSettings?.().catch(()=>setNavigationError('Could not open model settings.'));}
  // === [TẦNG 3 - BỐI CẢNH HỆ THỐNG & STORE]: Chỉ hydrate phiên được yêu cầu ===
  const chat = useChatSessions(sessionId);
  const controls = useDesktopWindowControls('chat');
  const context = chat.sessionContext(chat.activeSessionId);
  const undo = useChatDeletionUndo(context);
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Không dựng sidebar hay cây dự án thứ hai ===
  return <div className="detached-chat-root"><TooltipLayer />
    {navigationError&&<p className="chat-action-notice" role="alert">{t(navigationError)}</p>}
    {chat.storageError && <p className="chat-action-notice" role="alert">{chat.storageError}{chat.conflictSessionIds.length > 0 && <button className="ui-button" type="button" onClick={() => chat.saveAsNewSession()}>{t("Save as new chat")}</button>}</p>}
    {chat.storageLoading || context.loading ? <p className="code-view-message" role="status">{t("Loading chat…")}</p> : context.session ? <ChatWindow {...context} undo={undo} onManageModels={manageModels} headingActions={<WindowControls {...controls} />} /> : <><header className="chat-window-heading"><h1>{t("Chat deleted")}</h1><WindowControls {...controls} /></header><p className="code-view-message">{t("This chat has been deleted.")}</p></>}
  </div>;
}
