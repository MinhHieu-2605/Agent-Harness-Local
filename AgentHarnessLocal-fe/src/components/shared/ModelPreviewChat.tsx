// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Ô thử phản hồi nằm trong trang cài đặt mô hình ===
import { useId, useState } from 'react';
import type { FormEvent, KeyboardEvent } from 'react';
import type { ChatModel } from '../../config/chat.config';
import { MODEL_PREVIEW_MAX_LENGTH } from '../../config/models.config';
import { chatApiError, chatApiErrorCode } from '../../core/utils/chatApi.util';
import { useTranslation } from '../../effects/useTranslation.effect';
import { Icon } from '../ui/Icon';
import { ChatModelMenu } from './ChatModelMenu';
import type { PreviewModelReply } from '../../config/models.config';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Mỗi lượt thử gửi đến mô hình đang chọn ===
interface Props {
  models: readonly ChatModel[];
  defaultModelId: string;
  onSend: PreviewModelReply;
}

export function ModelPreviewChat({ models, defaultModelId, onSend }: Props) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Chỉ giữ lượt thử mới nhất trong màn cài đặt ===
  const title = useId();
  const t = useTranslation();
  const [selectedModelId, setSelectedModelId] = useState<string | null>(null);
  const modelId = selectedModelId ?? defaultModelId;
  const [draft, setDraft] = useState('');
  const [message, setMessage] = useState('');
  const [answer, setAnswer] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const canSend = !busy && draft.trim().length > 0 && models.some(model => model.id === modelId && !model.unavailableReason);

  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Gửi đúng câu vừa nhập ===
  function selectModel(next: string) {
    if (next === modelId) return;
    setSelectedModelId(next);
    setMessage('');
    setAnswer('');
    setError('');
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSend) return;
    const prompt = draft.trim();
    setSelectedModelId(modelId);
    setDraft('');
    setMessage(prompt);
    setAnswer('');
    setError('');
    setBusy(true);
    try {
      setAnswer(await onSend(modelId, prompt));
    } catch (problem) {
      const code = chatApiErrorCode(problem);
      setError(code === 'busy' ? 'Another model connection test is still running. Try again shortly.'
        : code === 'thinking' ? 'This model cannot run this test with Thinking off.'
        : chatApiError(problem));
      setDraft(prompt);
    } finally {
      setBusy(false);
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && canSend) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  }

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Câu thử và kết quả nằm ngay trên trang ===
  return <section className="model-preview-section" aria-labelledby={title}>
    <header className="model-preview-heading">
      <Icon name="model-preview" />
      <h2 id={title}>{t('Test chat')}</h2>
    </header>
    <div className="model-preview-chat">
      <div className="model-preview-messages" role="log" tabIndex={message ? 0 : undefined}>
        {message && <p className="model-preview-message" data-role="user" dir="auto">{message}</p>}
        {busy && <p className="model-preview-status" role="status">{t('Waiting for model…')}</p>}
        {answer && <p className="model-preview-message" dir="auto">{answer}</p>}
        {error && <p className="model-preview-status ui-field-error" role="alert">{t(error)}</p>}
      </div>
      <form className="model-preview-composer chat-composer" onSubmit={send}>
        <textarea className="chat-composer-input" rows={1} aria-label={t('Enter a test message')}
          placeholder={t('Enter a test message')} value={draft} maxLength={MODEL_PREVIEW_MAX_LENGTH}
          disabled={!models.some(model => !model.unavailableReason)} readOnly={busy}
          onChange={event => setDraft(event.target.value)} onKeyDown={handleKeyDown} />
        <div className="model-preview-toolbar chat-composer-controls">
          <ChatModelMenu models={models} value={modelId} hideManageModels disabled={busy || models.length === 0}
            onChange={selectModel} />
          <button type="submit" className="chat-send-button" aria-label={t('Send message')} disabled={!canSend}>
            <Icon name="send" />
          </button>
        </div>
      </form>
    </div>
  </section>;
}
