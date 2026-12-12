// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Giới hạn và tên mặc định dùng chung ===
import { AUTO_CHAT_TITLE_LENGTH, NEW_CHAT_TITLE } from '../../config/chat.config';

// === [TẦNG 9 - HÀM TIỆN ÍCH THUẦN TÚY]: Rút gọn dòng nội dung đầu, không giả lập mô hình tóm tắt ===
export function getAutoChatTitle(content: string) {
  const line = content.trim().split(/\r?\n/, 1)[0].replace(/\s+/g, ' ');
  if (!line) return NEW_CHAT_TITLE;
  const characters = Array.from(line);
  return characters.length > AUTO_CHAT_TITLE_LENGTH ? `${characters.slice(0, AUTO_CHAT_TITLE_LENGTH - 1).join('').trimEnd()}…` : line;
}
