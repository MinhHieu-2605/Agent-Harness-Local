// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Cửa sổ chat nhận dữ liệu, không tự gọi model hoặc API ===
import { useTranslation } from '../../effects/useTranslation.effect';
import type { ReactNode } from 'react';
import { lazy, Suspense, useEffect, useState } from 'react';
import { CHAT_STREAM_IDLE_MS } from '../../config/chatApi.config';
import { DEFAULT_APPROVAL_MODE, NEW_CHAT_TITLE } from '../../config/chat.config';
import type { ChatAttachment, ChatMessage, ChatPageContext } from '../../config/chat.config';
import type { ChatChangeSelection } from '../../config/agentActivity.config';
import type { CodeFileSource } from '../../config/folder.config';
import type { OpenProjectSource } from '../../config/projectAnalysis.config';
import { createProjectSourceFile } from '../../core/utils/projectSource.util';
import { useFloatingComposer } from '../../effects/useFloatingComposer.effect';
import { ChatMessageItem } from './ChatMessageItem';
import { ChatEmptyState } from './ChatEmptyState';
import {ChatRequestStatus} from './ChatRequestStatus';
import {useChatAutoScroll} from '../../effects/useChatAutoScroll.effect';
import {ChatMessageNavigation} from './ChatMessageNavigation';
import { ChatComposer } from './ChatComposer';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Một dòng tin chỉ hiển thị dữ liệu thực của phiên ===
export interface ChatWindowProps extends ChatPageContext { headingActions?: ReactNode; }
const EMPTY_ATTACHMENTS: readonly ChatAttachment[] = [];
const EMPTY_MESSAGES: readonly ChatMessage[] = [];
const ChatChangesPanel = lazy(() => import('./ChatChangesPanel').then(module => ({ default: module.ChatChangesPanel })));
const ProjectSourceDialog = lazy(() => import('./ProjectSourceDialog').then(module => ({ default: module.ProjectSourceDialog })));

export function ChatWindow({ session, undo, loading, sending=false,partial,onRespondApproval,requestError,onStop,onRetry,onCopyMessage,onCopyCode,onRunCode,onOpenProjectSource,onReviewChanges, projectName, models, defaultApprovalMode = DEFAULT_APPROVAL_MODE, defaultModelId, onDraftChange, onCodeModeChange, onApprovalChange, onModelChange, onThinkingChange, onManageModels, onSend, onAddAttachments, onRemoveAttachment, headingActions }: ChatWindowProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Ngôn ngữ giao diện dùng chung ===
  const t = useTranslation();
  const [sourcePreview, setSourcePreview] = useState<{ sessionId: string; file: CodeFileSource } | null>(null);
  const [quietProgress, setQuietProgress] = useState<string>();
  const [localChanges, setLocalChanges] = useState<{ sessionId: string; selection: ChatChangeSelection } | null>(null);
  const localSelection = localChanges && localChanges.sessionId === session?.id ? localChanges.selection : null;
  const reviewChanges = onReviewChanges ?? ((selection: ChatChangeSelection) => {
    if (session) setLocalChanges({ sessionId: session.id, selection });
  });
  const openProjectSource: OpenProjectSource = onOpenProjectSource ?? ((projectId, citation) => {
    const file = createProjectSourceFile(projectId, citation);
    if (file && session) setSourcePreview({ sessionId: session.id, file });
  });
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Đo composer nổi mà không thay state hoặc bố cục nội dung ===
  const { windowRef, composerRef, scrollRef } = useFloatingComposer();
  const {showJump, jumpToBottom, jumpToMessage} = useChatAutoScroll(scrollRef, session?.id);
  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Lời chào chỉ hiện khi phiên chưa có tin nhắn ===
  const rawTitle = session?.title ?? NEW_CHAT_TITLE;
  const title = rawTitle === NEW_CHAT_TITLE && session?.titleMode !== 'custom' ? t(NEW_CHAT_TITLE) : rawTitle;
  const savedMessages=session?.messages??EMPTY_MESSAGES;
  const visiblePartial=sending&&partial&&!savedMessages.some(message=>message.requestId===partial.requestId&&(!message.interrupted||(message.streamSequence??0)>=partial.sequence))&&(partial.content||partial.thinking||partial.activities?.length||partial.projectAnalysis)?partial:undefined;
  const awaitingApproval = partial?.activities?.some(activity => activity.status === 'pending') ?? false;
  const runningTool = visiblePartial?.activities?.some(activity => activity.status === 'running') ?? false;
  const progress = visiblePartial && `${visiblePartial.requestId}:${visiblePartial.sequence}`;
  const waitingForOutput = progress !== undefined && progress === quietProgress;
  const thinkingActive = visiblePartial?.thinkingActive === true && !waitingForOutput && !awaitingApproval && !runningTool;
  const messages=visiblePartial&&savedMessages.at(-1)?.interrupted&&(!savedMessages.at(-1)?.activities?.length||savedMessages.at(-1)?.requestId===visiblePartial.requestId)?savedMessages.slice(0,-1):savedMessages;
  const draft = session?.draft ?? '';
  const attachments = session?.attachments ?? EMPTY_ATTACHMENTS;
  const approvalMode = session ? session.approvalMode ?? DEFAULT_APPROVAL_MODE : defaultApprovalMode;
  const modelId = session?.modelId ?? defaultModelId ?? null;

  // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Hiện trạng thái chờ khi luồng tạm im, giữ request đang chạy ===
  useEffect(() => {
    if (!progress || awaitingApproval || runningTool) return;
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
          {messages.map((message) => <ChatMessageItem key={message.id} message={message} undo={undo} onRunCode={onRunCode} onCopy={onCopyMessage} onCopyCode={onCopyCode} onOpenProjectSource={openProjectSource} onReviewChanges={reviewChanges} disabled={sending} onRegenerate={message.role==='assistant'&&message.id===savedMessages.at(-1)?.id?onRetry:undefined} />)}
          {visiblePartial&&<ChatMessageItem key={`stream-${visiblePartial.requestId}`} streaming undo={undo} approvalSessionId={visiblePartial.sessionId} onRespondApproval={onStop?onRespondApproval:undefined} thinkingActive={thinkingActive} onCopyCode={onCopyCode} onOpenProjectSource={openProjectSource} message={{id:visiblePartial.requestId,role:'assistant',content:visiblePartial.content,thinking:visiblePartial.thinking,thinkingMs:visiblePartial.thinkingMs,activities:visiblePartial.activities,modelName:visiblePartial.modelName,projectAnalysis:visiblePartial.projectAnalysis}} />}
          {(sending||requestError||messages.at(-1)?.role==='user'||savedMessages.at(-1)?.interrupted)&&<ChatRequestStatus pending={sending} awaitingApproval={awaitingApproval} runningTool={runningTool} streaming={!!visiblePartial?.content && !waitingForOutput} error={requestError} canRetry={savedMessages.at(-1)?.role==='user'} onRetry={onRetry} />}
        </ol>
      </div>
      {!loading && <ChatMessageNavigation messages={messages} showJump={showJump} thinkingActive={thinkingActive} onJump={jumpToMessage} onBottom={jumpToBottom} />}
      <div ref={composerRef} className="chat-composer-slot" inert={loading || undefined}>
        <ChatComposer sending={sending} onStop={onStop} attachments={attachments} onAddAttachments={onAddAttachments} onRemoveAttachment={onRemoveAttachment} onManageModels={onManageModels} thinking={session?.thinking===true} onThinkingChange={onThinkingChange} draft={draft} codeMode={session?.codeMode === true} onCodeModeChange={onCodeModeChange} approvalMode={approvalMode} modelId={modelId} models={models} onDraftChange={onDraftChange} onApprovalChange={onApprovalChange} onModelChange={onModelChange} onSend={onSend} />
      </div>
      {localSelection && <div className="chat-changes-standalone"><Suspense fallback={null}>
        <ChatChangesPanel messages={savedMessages} selection={localSelection} restored={undo?.restored} onSelect={reviewChanges} onClose={() => setLocalChanges(null)} />
      </Suspense></div>}
      {sourcePreview && sourcePreview.sessionId === session?.id && <Suspense fallback={<p className="chat-action-notice" role="status">{t('Loading file…')}</p>}>
        <ProjectSourceDialog key={`${sourcePreview.file.id}:${sourcePreview.file.citation?.line}`} source={sourcePreview.file} onClose={() => setSourcePreview(null)} />
      </Suspense>}
    </section>
  );
}
