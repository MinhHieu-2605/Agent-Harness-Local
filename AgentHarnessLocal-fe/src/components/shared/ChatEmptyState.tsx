// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Nội dung dùng chung, chuyển động ở stylesheet ===
import { useTranslation } from '../../effects/useTranslation.effect';
import { CHAT_WELCOME_PROMPTS } from '../../config/chat.config';
// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Cùng lời chào cho chat chính và chat riêng ===
interface ChatEmptyStateProps { projectName?: string; }
export function ChatEmptyState({ projectName }: ChatEmptyStateProps) {
  const t = useTranslation();
  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Tên dự án không hardcode vào nội dung ===
  const phrases = CHAT_WELCOME_PROMPTS.map((text) => t(text).replace('{project}', projectName ? `${t(' in ')}${projectName}` : ''));
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Một câu mỗi lần, không đọc lặp cho screen reader ===
  return <div className="chat-empty-state"><h2 key={projectName ?? ''} aria-label={phrases[0]}>{phrases.map((text) => <span className="chat-welcome-phrase" aria-hidden="true" key={text}>{text}</span>)}</h2></div>;
}
