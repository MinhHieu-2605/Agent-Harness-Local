// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: State giao diện và biểu tượng dùng chung ===
import { useTranslation } from '../../effects/useTranslation.effect';
import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import type { IconName } from '../../config/navigation.config';
import { Icon } from '../ui/Icon';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Nhóm chỉ quản lý thu gọn, thao tác thêm nhận qua props ===
interface ChatSectionProps {
  title: string;
  children: ReactNode;
  onAdd?: () => void;
  addLabel?: string;
  addIcon?: IconName;
}

export function ChatSection({ title, children, onAdd, addLabel, addIcon = 'new-chat' }: ChatSectionProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Ngôn ngữ giao diện dùng chung ===
  const t = useTranslation();
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Trạng thái mở riêng và ID vùng nội dung ===
  const [isExpanded, setIsExpanded] = useState(true);
  const contentId = useId();

  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Thu gọn không xóa dữ liệu; thêm sẽ mở nhóm ===
  function handleToggle() {
    setIsExpanded((expanded) => !expanded);
  }

  function handleAdd() {
    setIsExpanded(true);
    onAdd?.();
  }

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Nút thêm và nút thu gọn độc lập, có hỗ trợ bàn phím ===
  return (
    <section className="chat-section" aria-label={title}>
      <div className="chat-section-heading">
        <h2>
          <button className="chat-section-toggle" type="button" onClick={handleToggle} aria-expanded={isExpanded} aria-controls={contentId} aria-label={`${isExpanded ? t("Collapse") : t("Expand")} ${title}`}>
            <span>{title}</span>
            <Icon name="chevron" className="chat-section-chevron" />
          </button>
        </h2>
        {onAdd && <button className="ui-icon-button chat-section-add" type="button" onClick={handleAdd} aria-label={addLabel} data-tooltip={addLabel}><Icon name={addIcon} /></button>}
      </div>
      <div id={contentId} hidden={!isExpanded}>{children}</div>
    </section>
  );
}
