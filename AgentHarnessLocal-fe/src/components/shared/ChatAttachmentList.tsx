// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Danh sách nhận file qua props và chỉ hiển thị metadata ===
import { useTranslation } from '../../effects/useTranslation.effect';
import type { ChatAttachment } from '../../config/chat.config';
import { Icon } from '../ui/Icon';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Có callback gỡ ở bản nháp, chỉ đọc khi nằm trong tin nhắn ===
interface ChatAttachmentListProps {
  attachments: readonly ChatAttachment[];
  onRemove?: (id: string) => void;
}
interface ChatAttachmentChipProps {
  attachment: ChatAttachment;
  onRemove?: (id: string) => void;
}

function ChatAttachmentChip({ attachment, onRemove }: ChatAttachmentChipProps) {
  const t = useTranslation();
  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Thư mục giữ số tệp và tên thật, không đọc nội dung vào RAM ===
  const icon = attachment.kind === 'folder' ? 'folder' : 'file';
  const label = attachment.kind === 'folder' ? `${attachment.name} (${attachment.files.length})` : attachment.name;
  const removeLabel = `${t('Remove')} ${attachment.name}`;

  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Chỉ gỡ khỏi phiên chat, không xóa file trên máy ===
  function handleRemove() { onRemove?.(attachment.id); }

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Tên dài rút gọn, vẫn có tooltip đầy đủ ===
  return <li className="chat-attachment-chip" data-tooltip={label}><Icon name={icon} /><span>{label}</span>{onRemove && <button className="ui-icon-button" type="button" onClick={handleRemove} aria-label={removeLabel} data-tooltip={removeLabel}><Icon name="close" /></button>}</li>;
}

export function ChatAttachmentList({ attachments, onRemove }: ChatAttachmentListProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Ngôn ngữ giao diện dùng chung ===
  const t = useTranslation();
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Không chiếm diện tích khi chưa có đính kèm ===
  if (!attachments.length) return null;
  return <ul className="chat-attachments" aria-label={t("Attachments")}>{attachments.map((attachment) => <ChatAttachmentChip key={attachment.id} attachment={attachment} onRemove={onRemove} />)}</ul>;
}
