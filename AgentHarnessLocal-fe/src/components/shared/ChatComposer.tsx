// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Form giao diện, chọn mô hình và menu phê duyệt dùng chung ===
import { useTranslation } from '../../effects/useTranslation.effect';
import { useId } from 'react';
import type { ChangeEvent, FormEvent, KeyboardEvent } from 'react';
import type { ApprovalMode, ChatAttachment, ChatAttachmentKind, ChatModel } from '../../config/chat.config';
import { Icon } from '../ui/Icon';
import { SelectField } from '../ui/SelectField';
import { ChatAttachmentMenu } from './ChatAttachmentMenu';
import { ChatAttachmentList } from './ChatAttachmentList';
import { ChatPermissionMenu } from './ChatPermissionMenu';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Bản nháp và thiết lập nhận qua props ===
interface ChatComposerProps {
  draft: string;
  attachments?: readonly ChatAttachment[];
  onAddAttachments: (files: File[], kind: ChatAttachmentKind) => void;
  onRemoveAttachment: (id: string) => void;
  approvalMode: ApprovalMode;
  modelId: string | null;
  models: readonly ChatModel[];
  onDraftChange: (value: string) => void;
  onApprovalChange: (mode: ApprovalMode) => void;
  onModelChange: (id: string) => void;
  onSend: () => void;
}

const EMPTY_ATTACHMENTS: readonly ChatAttachment[] = [];

export function ChatComposer({ draft, attachments = EMPTY_ATTACHMENTS, onAddAttachments, onRemoveAttachment, approvalMode, modelId, models, onDraftChange, onApprovalChange, onModelChange, onSend }: ChatComposerProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Ngôn ngữ giao diện dùng chung ===
  const t = useTranslation();
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: ID độc lập cho bộ chọn mô hình ===
  const modelFieldId = useId();

  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Không tạo option mẫu khi chưa có mô hình ===
  const options = models.map((model) => ({ value: model.id, label: model.name }));
  const selectedModel = models.find((model) => model.id === modelId);
  const canSend = Boolean((draft.trim() || attachments.length > 0) && selectedModel);
  const modelTitle = models.length === 0 ? t("No model configured") : t("Model");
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
      <textarea className="chat-composer-input" aria-label={t("Message")} placeholder={t("Message Agent…")} value={draft} onChange={handleChange} onKeyDown={handleKeyDown} rows={1} />
      <div className="chat-composer-toolbar">
        <div className="chat-composer-actions">
          <ChatAttachmentMenu onAdd={onAddAttachments} />
          <ChatPermissionMenu value={approvalMode} onChange={onApprovalChange} />
        </div>
        <div className="chat-composer-controls">
          <div className="chat-model-picker">
            <SelectField id={modelFieldId} label={t("Model")} title={modelTitle} value={selectedModel?.id ?? ''} options={options} onChange={onModelChange} disabled={models.length === 0} />
          </div>
          <button className="chat-send-button" type="submit" aria-label={t("Send message")} disabled={!canSend} data-tooltip={sendTitle}><Icon name="send" /></button>
        </div>
      </div>
    </form>
  );
}
