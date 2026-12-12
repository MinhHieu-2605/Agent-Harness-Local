// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Cửa sổ chat nhận dữ liệu, không tự gọi model hoặc API ===
import { useTranslation } from '../../effects/useTranslation.effect';
import type { ReactNode } from 'react';
import { DEFAULT_APPROVAL_MODE, NEW_CHAT_TITLE } from '../../config/chat.config';
import type { ChatAttachment, ChatMessage, ChatPageContext } from '../../config/chat.config';
import { useFloatingComposer } from '../../effects/useFloatingComposer.effect';
import { ChatAttachmentList } from './ChatAttachmentList';
import { ChatEmptyState } from './ChatEmptyState';
import { ChatComposer } from './ChatComposer';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Một dòng tin chỉ hiển thị dữ liệu thực của phiên ===
export interface ChatWindowProps extends ChatPageContext { headingActions?: ReactNode; }
interface ChatMessageItemProps { message: ChatMessage; }
const EMPTY_ATTACHMENTS: readonly ChatAttachment[] = [];
const EMPTY_MESSAGES: readonly ChatMessage[] = [];

function ChatMessageItem({ message }: ChatMessageItemProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Ngôn ngữ giao diện dùng chung ===
  const t = useTranslation();
  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Vai trò quyết định cách trình bày, không tạo nội dung mẫu ===
  const author = message.role === 'user' ? t("You") : t("Agent");

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Nội dung thuần văn bản, giữ xuống dòng ===
  return <li className={`chat-message chat-message--${message.role}`}><span className="chat-message-author">{author}</span>{message.content && <div className="chat-message-content">{message.content}</div>}{message.attachments && <ChatAttachmentList attachments={message.attachments} />}</li>;
}

export function ChatWindow({ session, loading, projectName, models, onDraftChange, onApprovalChange, onModelChange, onSend, onAddAttachments, onRemoveAttachment, headingActions }: ChatWindowProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Ngôn ngữ giao diện dùng chung ===
  const t = useTranslation();
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Đo composer nổi mà không thay state hoặc bố cục nội dung ===
  const { windowRef, composerRef, scrollRef } = useFloatingComposer();
  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Lời chào chỉ hiện khi phiên chưa có tin nhắn ===
  const rawTitle = session?.title ?? NEW_CHAT_TITLE;
  const title = rawTitle === NEW_CHAT_TITLE && session?.titleMode !== 'custom' ? t(NEW_CHAT_TITLE) : rawTitle;
  const messages = session?.messages ?? EMPTY_MESSAGES;
  const draft = session?.draft ?? '';
  const attachments = session?.attachments ?? EMPTY_ATTACHMENTS;
  const approvalMode = session?.approvalMode ?? DEFAULT_APPROVAL_MODE;
  const modelId = session?.modelId ?? null;

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Header, vùng cuộn riêng và composer cố định dưới cùng ===
  return (
    <section ref={windowRef} className="chat-window" aria-label={t("Chat window")}>
      <header className="chat-window-heading"><h1 data-tooltip={title}>{title}</h1>{headingActions && <div className="chat-heading-toolbar">{headingActions}</div>}</header>
      {!loading && messages.length === 0 && <ChatEmptyState projectName={projectName} />}
      <div ref={scrollRef} className="chat-messages-scroll">
        {loading && <p className="code-view-message" role="status">{t("Loading chat…")}</p>}
        <ol className="chat-messages" aria-label={t("Conversation messages")} aria-live="polite">
          {messages.map((message) => <ChatMessageItem key={message.id} message={message} />)}
        </ol>
      </div>
      <div ref={composerRef} className="chat-composer-slot" inert={loading || undefined}>
        <ChatComposer attachments={attachments} onAddAttachments={onAddAttachments} onRemoveAttachment={onRemoveAttachment} draft={draft} approvalMode={approvalMode} modelId={modelId} models={models} onDraftChange={onDraftChange} onApprovalChange={onApprovalChange} onModelChange={onModelChange} onSend={onSend} />
      </div>
    </section>
  );
}
