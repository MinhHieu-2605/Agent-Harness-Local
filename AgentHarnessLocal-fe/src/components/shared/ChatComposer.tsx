// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Form giao diện, chọn mô hình và menu phê duyệt dùng chung ===
import { useTranslation } from '../../effects/useTranslation.effect';
import { usePermissionPolicy } from '../../core/hooks/usePermissionPolicy.hook';
import type { ChangeEvent, FormEvent, KeyboardEvent } from 'react';
import type { ApprovalMode, ChatAttachment, ChatAttachmentKind, ChatModel } from '../../config/chat.config';
import { Icon } from '../ui/Icon';
import {ChatModelMenu} from './ChatModelMenu';
import { ChatAttachmentMenu } from './ChatAttachmentMenu';
import { ChatAttachmentList } from './ChatAttachmentList';
import { ChatPermissionMenu } from './ChatPermissionMenu';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Bản nháp và thiết lập nhận qua props ===
interface ChatComposerProps {
  draft: string;
  codeMode: boolean;
  sshConnected?: boolean;
  onCodeModeChange: (value: boolean) => void;
  attachments?: readonly ChatAttachment[];
  onAddAttachments: (files: File[], kind: ChatAttachmentKind) => void;
  onRemoveAttachment: (id: string) => void;
  approvalMode: ApprovalMode;
  modelId: string | null;
  thinking:boolean;
  sending?:boolean;
  onStop?:()=>void;
  onContinue?:()=>void;
  onManageModels?:()=>void;
  onReconnectColab?:()=>void;
  onThinkingChange:(value:boolean)=>void;
  models: readonly ChatModel[];
  onDraftChange: (value: string) => void;
  onApprovalChange: (mode: ApprovalMode) => void;
  onModelChange: (id: string) => void;
  onSend: () => void;
}

const EMPTY_ATTACHMENTS: readonly ChatAttachment[] = [];

export function ChatComposer({ draft, codeMode, sshConnected = false, onCodeModeChange, attachments = EMPTY_ATTACHMENTS, onAddAttachments, onRemoveAttachment, approvalMode, modelId, models, thinking, sending=false, onStop, onContinue, onThinkingChange, onManageModels, onReconnectColab, onDraftChange, onApprovalChange, onModelChange, onSend }: ChatComposerProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Ngôn ngữ giao diện dùng chung ===
  const t = useTranslation();
  const policy = usePermissionPolicy(sshConnected && codeMode);

  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Không tạo option mẫu khi chưa có mô hình ===

  const selectedModel = models.find((model) => model.id === modelId);
  const hasDraft = Boolean(draft.trim() || attachments.length > 0);
  const canSend = !sending && hasDraft && Boolean(selectedModel);
  const showContinue = Boolean(onContinue && (sending || !hasDraft));

  const continueTitle = t('Continue task');
  const sendTitle = selectedModel ? t("Send message") : t("No model configured");

  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Enter gửi khi đủ điều kiện, Shift+Enter giữ xuống dòng ===
  function handleChange(event: ChangeEvent<HTMLTextAreaElement>) {
    onDraftChange(event.target.value);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (canSend) onSend();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && canSend) {
      event.preventDefault();
      onSend();
    }
  }

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Composer dưới cửa sổ, mô hình trống và khóa gửi khi chưa cấu hình ===
  return (
    <form className="chat-composer" onSubmit={handleSubmit} aria-label={t("Compose a message")}>
      <ChatAttachmentList attachments={attachments} onRemove={onRemoveAttachment} />
      <textarea disabled={sending} className="chat-composer-input" aria-label={t("Message")} placeholder={t("Message Agent…")} value={draft} onChange={handleChange} onKeyDown={handleKeyDown} rows={1} />
      <div className="chat-composer-toolbar">
        <div className="chat-composer-actions" inert={sending||undefined}>
          <ChatAttachmentMenu onAdd={onAddAttachments} />
          <ChatPermissionMenu value={approvalMode} onChange={onApprovalChange}
            sshPolicy={sshConnected && codeMode ? policy.rows?.find(row => row.id === 'sshCommand') : undefined}
            sshReadOnly={sshConnected && !codeMode} />
          <button type="button" className="chat-composer-toggle" role="switch" aria-checked={codeMode} disabled={sending} data-tooltip={t('Toggle Code Mode')} onClick={() => onCodeModeChange(!codeMode)}><Icon name="terminal" /><span>{t('Code Mode')}</span></button>
        </div>
        <div className="chat-composer-controls">
          <button type="button" className="chat-composer-toggle chat-thinking-toggle" role="switch" aria-checked={thinking} disabled={sending||!selectedModel?.thinking} aria-label={t('Thinking')} data-tooltip={t(selectedModel?.thinking?'Toggle Thinking':'This model does not support Thinking.')} onClick={()=>onThinkingChange(!thinking)}><Icon name="sparkles" /><span>{t('Thinking')}</span></button>
          <ChatModelMenu disabled={sending} models={models} value={selectedModel?.id??null} onChange={onModelChange} onManageModels={onManageModels} onReconnectColab={onReconnectColab} />
          {showContinue ? (
            <button className="chat-send-button chat-continue-button" type="button" aria-label={continueTitle} data-tooltip={continueTitle} disabled={!selectedModel} onClick={onContinue}><Icon name="play" /></button>
          ) : sending ? (
            <button className="chat-send-button ui-text-warning" type="button" aria-label={t('Stop response')} disabled={!onStop} data-tooltip={t('Stop response')} onClick={onStop}><Icon name="stop" /></button>
          ) : (
            <button className="chat-send-button" type="submit" aria-label={t("Send message")} disabled={!canSend} data-tooltip={sendTitle}><Icon name="send" /></button>
          )}
        </div>
      </div>
    </form>
  );
}
