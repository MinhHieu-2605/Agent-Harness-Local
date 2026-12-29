// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Cửa sổ chat nhận dữ liệu, không tự gọi model hoặc API ===
import { useTranslation } from '../../effects/useTranslation.effect';
import type { ReactNode } from 'react';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { CHAT_STREAM_IDLE_MS } from '../../config/chatApi.config';
import { DEFAULT_APPROVAL_MODE, NEW_CHAT_TITLE } from '../../config/chat.config';
import type { ChatAttachment, ChatMessage, ChatPageContext } from '../../config/chat.config';
import type { ChatChangeSelection } from '../../config/agentActivity.config';
import type { OpenCodeFile } from '../../config/folder.config';
import { useFloatingComposer } from '../../effects/useFloatingComposer.effect';
import { hasModelStepLog } from '../../core/utils/chatApi.util';
import { webProgressByMessage } from '../../core/utils/webProgress.util';
import { ChatMessageItem } from './ChatMessageItem';
import { ChatEmptyState } from './ChatEmptyState';
import {ChatRequestStatus} from './ChatRequestStatus';
import {useChatAutoScroll} from '../../effects/useChatAutoScroll.effect';
import {ChatMessageNavigation} from './ChatMessageNavigation';
import { ChatComposer } from './ChatComposer';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Một dòng tin chỉ hiển thị dữ liệu thực của phiên ===
export interface ChatWindowProps extends ChatPageContext { headingActions?: ReactNode; sshConnected?: boolean; composerContext?: ReactNode; sourcePreview?: OpenCodeFile; onCloseSourcePreview?: () => void; }
const EMPTY_ATTACHMENTS: readonly ChatAttachment[] = [];
const EMPTY_MESSAGES: readonly ChatMessage[] = [];
const ChatChangesPanel = lazy(() => import('./ChatChangesPanel').then(module => ({ default: module.ChatChangesPanel })));
const ProjectSourceDialog = lazy(() => import('./ProjectSourceDialog').then(module => ({ default: module.ProjectSourceDialog })));

export function ChatWindow({ session, undo, loading, sending=false,partial,replacingId,onRespondApproval,requestError,requestErrorCode,onDismissRequestError,onReconnectModel,onStop,onRetry,onContinue,onCopyMessage,onCopyCode,onRunCode,onOpenProjectSource,onReviewChanges, projectName, models, defaultApprovalMode = DEFAULT_APPROVAL_MODE, defaultModelId, onDraftChange, onCodeModeChange, onApprovalChange, onModelChange, onThinkingChange, onManageModels, onSend, onAddAttachments, onRemoveAttachment, headingActions, sshConnected, composerContext, sourcePreview, onCloseSourcePreview }: ChatWindowProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Ngôn ngữ giao diện dùng chung ===
  const t = useTranslation();
  const [quietProgress, setQuietProgress] = useState<string>();
  const [localChanges, setLocalChanges] = useState<{ sessionId: string; selection: ChatChangeSelection } | null>(null);
  const localSelection = localChanges && localChanges.sessionId === session?.id ? localChanges.selection : null;
  const reviewChanges = onReviewChanges ?? ((selection: ChatChangeSelection) => {
    if (session) setLocalChanges({ sessionId: session.id, selection });
  });
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Đo composer nổi mà không thay state hoặc bố cục nội dung ===
  const { windowRef, composerRef, scrollRef } = useFloatingComposer();
  const {showJump, jumpToBottom, jumpToMessage} = useChatAutoScroll(scrollRef, session?.id);
  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Lời chào chỉ hiện khi phiên chưa có tin nhắn ===
  const rawTitle = session?.title ?? NEW_CHAT_TITLE;
  const title = rawTitle === NEW_CHAT_TITLE && session?.titleMode !== 'custom' ? t(NEW_CHAT_TITLE) : rawTitle;
  const savedMessages=session?.messages??EMPTY_MESSAGES;
  const visiblePartial=sending&&partial&&!savedMessages.some(message=>message.requestId===partial.requestId&&(!message.interrupted||(message.streamSequence??0)>=partial.sequence))&&(partial.content||partial.thinking||partial.modelSteps?.some(hasModelStepLog)||partial.promptDocuments?.length||partial.activities?.length||partial.projectAnalysis)?partial:undefined;
  const awaitingApproval = partial?.activities?.some(activity => activity.status === 'pending') ?? false;
  const runningActivity = visiblePartial?.activities?.find(activity => activity.status === 'running');
  const runningTool = Boolean(runningActivity);
  const runningToolLabel = runningActivity?.preview.name === 'list_files' && runningActivity.preview.path === '.'
    ? 'Inspecting the project root…'
    : runningActivity?.preview.name === 'create_directory' ? 'Creating a folder…' : undefined;
  const progress = sending ? `${session?.id}:${partial?.requestId??"waiting"}:${partial?.sequence??0}` : undefined;
  const waitingForOutput = progress !== undefined && progress === quietProgress;
  const thinkingActive = visiblePartial?.thinkingActive === true && !waitingForOutput && !awaitingApproval && !runningTool;
  const lastMessage=savedMessages.at(-1);
  const canContinue=Boolean(onContinue&&(sending
    ? onStop&&waitingForOutput&&!awaitingApproval&&!runningTool
    : lastMessage?.role==='user'||lastMessage?.interrupted));
  // Giữ nhật ký thao tác trong phiên, chỉ hiển thị câu trả lời mới nhất của cùng câu hỏi.
  const history = useMemo(() => savedMessages.filter((message, index) => {
    const next = savedMessages[index + 1];
    return !(message.role === 'assistant' && !message.interrupted && message.activities?.length
      && next?.role === 'assistant' && !next.interrupted);
  }), [savedMessages]);
  const replacing = sending && lastMessage?.role === 'assistant' && !lastMessage.interrupted
    && (lastMessage.id === replacingId || Boolean(visiblePartial));
  const resuming = visiblePartial && lastMessage?.interrupted && (
    lastMessage.requestId === visiblePartial.requestId ||
    (!lastMessage.content.trim() && !lastMessage.modelSteps?.some(hasModelStepLog) && !lastMessage.activities?.length && !lastMessage.projectAnalysis)
  );
  const messages = replacing || resuming ? history.slice(0, -1) : history;
  const webCards = useMemo(() => webProgressByMessage(messages, visiblePartial || undefined), [messages, visiblePartial]);
  const draft = session?.draft ?? '';
  const attachments = session?.attachments ?? EMPTY_ATTACHMENTS;
  const approvalMode = session ? session.approvalMode ?? DEFAULT_APPROVAL_MODE : defaultApprovalMode;
  const modelId = session?.modelId ?? defaultModelId ?? null;

  // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Hiện trạng thái chờ khi luồng tạm im, giữ request đang chạy ===
  useEffect(() => {
    if (!progress || awaitingApproval || runningTool) {setQuietProgress(undefined);return;}
    const timer = setTimeout(() => setQuietProgress(progress), CHAT_STREAM_IDLE_MS);
    return () => clearTimeout(timer);
  }, [progress, awaitingApproval, runningTool]);

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Header, vùng cuộn riêng và composer cố định dưới cùng ===
  return (
    <section ref={windowRef} className={`chat-window${localSelection ? ' chat-window-with-changes' : ''}`} aria-label={t("Chat window")}>
      <header className="chat-window-heading"><h1 data-tooltip={title}>{title}</h1>{headingActions && <div className="chat-heading-toolbar">{headingActions}</div>}</header>
      {!loading && messages.length === 0 && !visiblePartial && <ChatEmptyState projectName={projectName} />}
      <div ref={scrollRef} className="chat-messages-scroll">
        {loading && <p className="code-view-message" role="status">{t("Loading chat…")}</p>}
        <ol className="chat-messages" aria-label={t("Conversation messages")} aria-live="polite">
          {messages.map((message, index) => <ChatMessageItem previousMessage={messages[index - 1]} webSteps={webCards.get(message.id)} key={message.id} message={message} undo={undo} onRunCode={onRunCode} onCopy={onCopyMessage} onCopyCode={onCopyCode} onOpenProjectSource={onOpenProjectSource} onReviewChanges={reviewChanges} disabled={sending} onRegenerate={message.role==='assistant'&&!message.interrupted&&message.id===lastMessage?.id?onRetry:undefined} />)}
          {visiblePartial&&<ChatMessageItem webSteps={webCards.get(visiblePartial.requestId)} key={`stream-${visiblePartial.requestId}`} streaming undo={undo} approvalSessionId={visiblePartial.sessionId} onRespondApproval={onStop?onRespondApproval:undefined} thinkingActive={thinkingActive} onCopyCode={onCopyCode} onOpenProjectSource={onOpenProjectSource} message={{id:visiblePartial.requestId,role:'assistant',content:visiblePartial.content,modelSteps:visiblePartial.modelSteps,thinking:visiblePartial.thinking,thinkingMs:visiblePartial.thinkingMs,promptDocuments:visiblePartial.promptDocuments,activities:visiblePartial.activities,modelName:visiblePartial.modelName,projectAnalysis:visiblePartial.projectAnalysis}} />}
          {(sending||requestError||messages.at(-1)?.role==='user'||savedMessages.at(-1)?.interrupted)&&<ChatRequestStatus lastActivity={sending ? visiblePartial?.activities?.at(-1) : lastMessage?.interrupted ? lastMessage.activities?.at(-1) : undefined} pending={sending} awaitingApproval={awaitingApproval} runningTool={runningTool} runningToolLabel={runningToolLabel} streaming={!!visiblePartial?.content && !waitingForOutput} error={requestError} errorCode={requestErrorCode} onDismissError={onDismissRequestError} onReconnect={onReconnectModel} canRetry={!onContinue&&lastMessage?.role==='user'} onRetry={onRetry} />}
        </ol>
      </div>
      {!loading && <ChatMessageNavigation messages={messages} showJump={showJump} thinkingActive={thinkingActive} onJump={jumpToMessage} onBottom={jumpToBottom} />}
      <div ref={composerRef} className="chat-composer-slot" inert={loading || undefined}>
        {composerContext && <div className="chat-composer-context">{composerContext}</div>}
        <ChatComposer sending={sending} sshConnected={sshConnected} onStop={onStop} onContinue={canContinue?onContinue:undefined} attachments={attachments} onAddAttachments={onAddAttachments} onRemoveAttachment={onRemoveAttachment} onManageModels={onManageModels} onReconnectColab={onReconnectModel} thinking={session?.thinking===true} onThinkingChange={onThinkingChange} draft={draft} codeMode={session?.codeMode === true} onCodeModeChange={onCodeModeChange} approvalMode={approvalMode} modelId={modelId} models={models} onDraftChange={onDraftChange} onApprovalChange={onApprovalChange} onModelChange={onModelChange} onSend={onSend} />
      </div>
      {localSelection && <div className="chat-changes-standalone"><Suspense fallback={null}>
        <ChatChangesPanel messages={savedMessages} selection={localSelection} restored={undo?.restored} onSelect={reviewChanges} onClose={() => setLocalChanges(null)} />
      </Suspense></div>}
      {sourcePreview && onCloseSourcePreview && <Suspense fallback={<p className="chat-action-notice" role="status">{t('Loading file…')}</p>}>
        <ProjectSourceDialog key={`${sourcePreview.id}:${sourcePreview.citation?.line}`} file={sourcePreview} onClose={onCloseSourcePreview} />
      </Suspense>}
    </section>
  );
}
