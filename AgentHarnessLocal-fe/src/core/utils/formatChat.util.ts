// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Chỉ định dạng dữ liệu, không truy cập clipboard ===
import type { ChatSession } from '../../config/chat.config';

// === [TẦNG 9 - HÀM TIỆN ÍCH THUẦN TÚY]: Xuất lịch sử và metadata đính kèm, không đọc file ===
export function formatChat(session: ChatSession, markdown = false) {
  const heading = markdown ? `# ${session.title}` : session.title;
  const messages = session.messages.map((message) => {
    const author = message.role === 'user' ? 'You' : 'Agent';
    const files = message.attachments?.map((item) => `Attachment: ${item.name}`).join('\n');
    return [markdown ? `## ${author}` : `${author}:`, message.content, files].filter(Boolean).join('\n');
  });
  return [heading, ...messages].join('\n\n');
}
