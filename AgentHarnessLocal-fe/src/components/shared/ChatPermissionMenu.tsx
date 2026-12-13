// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Cấu hình ba chế độ và menu chung ===
import { useTranslation } from '../../effects/useTranslation.effect';
import { APPROVAL_OPTIONS } from '../../config/chat.config';
import type { ApprovalMode } from '../../config/chat.config';
import type { IconName } from '../../config/navigation.config';
import { ActionMenu } from '../ui/ActionMenu';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Chỉ thay lựa chọn của phiên qua props ===
interface ChatPermissionMenuProps {
  value: ApprovalMode;
  onChange: (mode: ApprovalMode) => void;
}

const APPROVAL_ICONS: Record<ApprovalMode, IconName> = { ask: 'shield', assisted: 'sparkles', full: 'warning' };

export function ChatPermissionMenu({ value, onChange }: ChatPermissionMenuProps) {
  const t = useTranslation();
  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Nhãn hiện tại theo cấu hình, không cấp quyền filesystem ở UI ===
  const current = APPROVAL_OPTIONS.find((option) => option.id === value) ?? APPROVAL_OPTIONS[0];

  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Mỗi hành động lưu một chế độ rõ ràng ===
  function handleAsk() { onChange('ask'); }
  function handleAssisted() { onChange('assisted'); }
  function handleFull() { onChange('full'); }

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Ba lựa chọn, đánh dấu nút đang được chọn ===
  return <ActionMenu className="chat-permission-trigger" label={`${t('Approval mode')}: ${t(current.label)}`} icon={APPROVAL_ICONS[current.id]} text={t(current.label)} danger={value === 'full'} actions={[
    { label: t(APPROVAL_OPTIONS[0].label), icon: 'shield', onClick: handleAsk, selected: value === 'ask' },
    { label: t(APPROVAL_OPTIONS[1].label), icon: 'sparkles', onClick: handleAssisted, selected: value === 'assisted' },
    { label: t(APPROVAL_OPTIONS[2].label), icon: 'warning', onClick: handleFull, selected: value === 'full', danger: true },
  ]} />;
}
