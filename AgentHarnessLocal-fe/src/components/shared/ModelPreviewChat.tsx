// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Cửa sổ thử phản hồi dùng dialog và icon chung ===
import { useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { MODEL_PREVIEW_MAX_LENGTH } from '../../config/models.config';
import { chatApiError, chatApiErrorCode } from '../../core/utils/chatApi.util';
import { useModalDialog } from '../../effects/useModalDialog.effect';
import { useTranslation } from '../../effects/useTranslation.effect';
import { Icon } from '../ui/Icon';
import { OptionMenu } from '../ui/OptionMenu';
import type { PreviewModelReply } from '../../config/models.config';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Mỗi lượt thử gửi đến mô hình đang chọn ===
interface Props {
  models: readonly { id: string; name: string }[];
  initialModelId: string;
  onSend: PreviewModelReply;
  onClose: () => void;
}

export function ModelPreviewChat({ models, initialModelId, onSend, onClose }: Props) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Chỉ giữ lượt thử mới nhất trong cửa sổ ===
  const dialog = useModalDialog();
  const title = useId();
  const input = useRef<HTMLInputElement>(null);
  const t = useTranslation();
  const [modelId, setModelId] = useState(initialModelId);
  const [draft, setDraft] = useState('');
  const [message, setMessage] = useState('');
  const [answer, setAnswer] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Gửi đúng câu vừa nhập ===
  function selectModel(next: string) {
    if (next === modelId) return;
    setModelId(next);
    setMessage('');
    setAnswer('');
    setError('');
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const prompt = draft.trim();
    if (busy || !prompt || !models.some(model => model.id === modelId)) return;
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
    input.current?.focus();
  }

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Khung chat nhỏ mở theo yêu cầu ===
  return <dialog ref={dialog} className="ui-dialog model-preview-dialog" aria-labelledby={title}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <header className="ui-dialog-heading">
      <Icon name="chat-bubble" />
      <h2 id={title}>{t('Test chat')}</h2>
      <button type="button" className="ui-icon-button" aria-label={t('Close dialog')} onClick={onClose}>
        <Icon name="close" />
      </button>
    </header>
    <div className="model-preview-picker">
      <OptionMenu id={`${title}-model`} label={t('Select model')} value={modelId}
        options={models.map(model => ({value: model.id, label: model.name}))}
        disabled={busy} onChange={selectModel} />
    </div>
    <div className="model-preview-messages" role="log">
      {message && <p className="model-preview-message" data-role="user" dir="auto">{message}</p>}
      {busy && <p className="model-preview-status" role="status">{t('Waiting for model…')}</p>}
      {answer && <p className="model-preview-message" dir="auto">{answer}</p>}
      {error && <p className="model-preview-status ui-field-error" role="alert">{t(error)}</p>}
    </div>
    <form className="model-preview-composer" onSubmit={send}>
      <input ref={input} className="ui-input" aria-label={t('Enter a test message')}
        placeholder={t('Enter a test message')} value={draft} maxLength={MODEL_PREVIEW_MAX_LENGTH}
        readOnly={busy} onChange={event => setDraft(event.target.value)} />
      <button type="submit" className="ui-icon-button" aria-label={t('Send message')}
        disabled={busy || draft.trim().length === 0}>
        <Icon name="send" />
      </button>
    </form>
  </dialog>;
}
