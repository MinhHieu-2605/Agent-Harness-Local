// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Chuyển Chat/Code/Browser theo yêu cầu, không giữ dữ liệu riêng ===
import { useTranslation } from '../../effects/useTranslation.effect';
interface WorkspaceViewTabsProps { activeView: 'chat' | 'code' | 'browser' | null; onChat: () => void; onCode: () => void; onBrowser: () => void; }

export function WorkspaceViewTabs({ activeView, onChat, onCode, onBrowser }: WorkspaceViewTabsProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Ngôn ngữ giao diện dùng chung ===
  const t = useTranslation();
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Ba nút rõ tên, giữ trên thanh File/Folder ===
  return <div className="workspace-view-tabs" role="tablist" aria-label={t("Workspace view")}>
    <button className="file-action" type="button" role="tab" aria-selected={activeView === 'chat'} aria-controls="workspace-chat-view" onClick={onChat}>{t("Chat")}</button>
    <button className="file-action" type="button" role="tab" aria-selected={activeView === 'code'} aria-controls="workspace-code-view" onClick={onCode}>{t("Code")}</button>
    <button className="file-action" type="button" role="tab" aria-selected={activeView === 'browser'} aria-controls="workspace-browser-view" onClick={onBrowser}>{t('Browser')}</button>
  </div>;
}
