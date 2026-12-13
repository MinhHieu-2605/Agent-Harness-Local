// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Mốc điều hướng chỉ hiển thị câu hỏi của người dùng ===
import type {ChatMessage} from '../../config/chat.config';
import {CHAT_QUESTION_PREVIEW_LENGTH} from '../../config/chat.config';
import {useTranslation} from '../../effects/useTranslation.effect';
import {Icon} from '../ui/Icon';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Điều hướng nhận ID tin nhắn và trạng thái cuộn ===
interface Props {
  messages: readonly ChatMessage[];
  showJump: boolean;
  thinkingActive: boolean;
  onJump: (id: string) => void;
  onBottom: () => void;
}

function questionPreview(message: ChatMessage, fallback: string): string {
  const content = message.content.trim().replace(/\s+/g, ' ') || message.attachments?.map(attachment => attachment.name).join(', ') || fallback;
  return content.length > CHAT_QUESTION_PREVIEW_LENGTH ? content.slice(0, CHAT_QUESTION_PREVIEW_LENGTH).trimEnd() + '…' : content;
}

export function ChatMessageNavigation({messages, showJump, thinkingActive, onJump, onBottom}: Props) {
  const t = useTranslation();
  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Mỗi mốc dùng nội dung đã rút gọn ===
  const questions = messages.filter(message => message.role === 'user');
  const bottomLabel = t(thinkingActive ? 'Model is thinking. Jump to latest' : 'Jump to latest');

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Hiển thị mốc và nút về cuối cạnh vùng cuộn ===
  return <>
    {questions.length > 0 && <nav className="chat-question-rail" aria-label={t('Your messages')}>
      {questions.map(message => {
        const preview = questionPreview(message, t('User message'));
        return <button key={message.id} type="button" className="chat-question-mark" aria-label={preview} data-tooltip={preview} onClick={() => onJump(message.id)} />;
      })}
    </nav>}
    {showJump && <button type="button" className="chat-jump-latest" aria-label={bottomLabel} data-tooltip={bottomLabel} onClick={onBottom}>
      {thinkingActive ? <span className="chat-request-activity" aria-hidden="true"><i /><i /><i /></span> : <Icon name="arrow" />}
    </button>}
  </>;
}
