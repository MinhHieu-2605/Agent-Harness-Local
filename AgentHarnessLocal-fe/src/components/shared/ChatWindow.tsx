// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Cửa sổ chat nhận dữ liệu, không tự gọi model hoặc API ===
import { useTranslation } from '../../effects/useTranslation.effect';
import type { ReactNode } from 'react';
import { DEFAULT_APPROVAL_MODE, NEW_CHAT_TITLE } from '../../config/chat.config';
import type { ChatAttachment, ChatMessage, ChatPageContext } from '../../config/chat.config';
import { useFloatingComposer } from '../../effects/useFloatingComposer.effect';
import { ChatMessageItem } from './ChatMessageItem';
import { ChatEmptyState } from './ChatEmptyState';
import {ChatRequestStatus} from './ChatRequestStatus';
import {useChatAutoScroll} from '../../effects/useChatAutoScroll.effect';
import { ChatComposer } from './ChatComposer';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Một dòng tin chỉ hiển thị dữ liệu thực của phiên ===
export interface ChatWindowProps extends ChatPageContext { headingActions?: ReactNode; }
const EMPTY_ATTACHMENTS: readonly ChatAttachment[] = [];
const EMPTY_MESSAGES: readonly ChatMessage[] = [];

export function ChatWindow({ session, loading, sending=false,partial,requestError,onStop,onRetry,onCopyMessage,onCopyCode,onRunCode, projectName, models, defaultModelId, onDraftChange, onApprovalChange, onModelChange, onThinkingChange, onManageModels, onSend, onAddAttachments, onRemoveAttachment, headingActions }: ChatWindowProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Ngôn ngữ giao diện dùng chung ===
  const t = useTranslation();
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Đo composer nổi mà không thay state hoặc bố cục nội dung ===
  const { windowRef, composerRef, scrollRef } = useFloatingComposer();
  useChatAutoScroll(scrollRef);
  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Lời chào chỉ hiện khi phiên chưa có tin nhắn ===
  const rawTitle = session?.title ?? NEW_CHAT_TITLE;
  const title = rawTitle === NEW_CHAT_TITLE && session?.titleMode !== 'custom' ? t(NEW_CHAT_TITLE) : rawTitle;
  const savedMessages=session?.messages??EMPTY_MESSAGES;
  const visiblePartial=sending&&partial&&!savedMessages.some(message=>message.requestId===partial.requestId&&(!message.interrupted||(message.streamSequence??0)>=partial.sequence))&&(partial.content||partial.thinking)?partial:undefined;
  const messages=visiblePartial&&savedMessages.at(-1)?.interrupted?savedMessages.slice(0,-1):savedMessages;
  const draft = session?.draft ?? '';
  const attachments = session?.attachments ?? EMPTY_ATTACHMENTS;
  const approvalMode = session?.approvalMode ?? DEFAULT_APPROVAL_MODE;
  const modelId = session?.modelId ?? defaultModelId ?? null;

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Header, vùng cuộn riêng và composer cố định dưới cùng ===
  return (
    <section ref={windowRef} className="chat-window" aria-label={t("Chat window")}>
      <header className="chat-window-heading"><h1 data-tooltip={title}>{title}</h1>{headingActions && <div className="chat-heading-toolbar">{headingActions}</div>}</header>
      {!loading && messages.length === 0 && <ChatEmptyState projectName={projectName} />}
      <div ref={scrollRef} className="chat-messages-scroll">
        {loading && <p className="code-view-message" role="status">{t("Loading chat…")}</p>}
        <ol className="chat-messages" aria-label={t("Conversation messages")} aria-live="polite">
          {messages.map((message) => <ChatMessageItem key={message.id} message={message} onRunCode={onRunCode} onCopy={onCopyMessage} onCopyCode={onCopyCode} disabled={sending} onRegenerate={message.role==='assistant'&&message.id===savedMessages.at(-1)?.id?onRetry:undefined} />)}
          {visiblePartial&&<ChatMessageItem key={`stream-${visiblePartial.requestId}`} streaming thinkingActive={!visiblePartial.content} onCopyCode={onCopyCode} message={{id:visiblePartial.requestId,role:'assistant',content:visiblePartial.content,thinking:visiblePartial.thinking,thinkingMs:visiblePartial.thinkingMs,modelName:visiblePartial.modelName}} />}
          {(sending||requestError||messages.at(-1)?.role==='user'||savedMessages.at(-1)?.interrupted)&&<ChatRequestStatus pending={sending} streaming={!!visiblePartial} error={requestError} canRetry={savedMessages.at(-1)?.role==='user'} onRetry={onRetry} />}
        </ol>
      </div>
      <div ref={composerRef} className="chat-composer-slot" inert={loading || undefined}>
        <ChatComposer sending={sending} onStop={onStop} attachments={attachments} onAddAttachments={onAddAttachments} onRemoveAttachment={onRemoveAttachment} onManageModels={onManageModels} thinking={session?.thinking===true} onThinkingChange={onThinkingChange} draft={draft} approvalMode={approvalMode} modelId={modelId} models={models} onDraftChange={onDraftChange} onApprovalChange={onApprovalChange} onModelChange={onModelChange} onSend={onSend} />
      </div>
    </section>
  );
}
