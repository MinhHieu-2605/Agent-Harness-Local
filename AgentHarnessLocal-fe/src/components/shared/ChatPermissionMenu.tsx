// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Cấu hình ba chế độ và menu chung ===
import { useTranslation } from '../../effects/useTranslation.effect';
import { APPROVAL_OPTIONS } from '../../config/chat.config';
import type { ApprovalMode } from '../../config/chat.config';
import type { ApprovalPolicyRow } from '../../config/settings.config';
import type { IconName } from '../../config/navigation.config';
import { ActionMenu } from '../ui/ActionMenu';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Chỉ thay lựa chọn của phiên qua props ===
interface ChatPermissionMenuProps {
  value: ApprovalMode;
  onChange: (mode: ApprovalMode) => void;
  sshPolicy?: ApprovalPolicyRow;
  sshReadOnly?: boolean;
}

const APPROVAL_ICONS: Record<ApprovalMode, IconName> = { ask: 'shield', assisted: 'sparkles', full: 'warning' };

export function ChatPermissionMenu({ value, onChange, sshPolicy, sshReadOnly }: ChatPermissionMenuProps) {
  const t = useTranslation();
  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Nhãn hiện tại theo cấu hình, không cấp quyền filesystem ở UI ===
  const current = APPROVAL_OPTIONS.find((option) => option.id === value) ?? APPROVAL_OPTIONS[0];
  const sshMessages = {
    allow: 'SSH commands run without per-command approval.',
    approvalRequired: 'SSH commands require approval each time.',
    deny: 'SSH commands are blocked.',
  } as const;
  function sshTooltip(mode: ApprovalMode, label: string) {
    const decision = sshPolicy?.[mode];
    if (sshReadOnly) return `${label} · ${t('SSH is read-only in Standard Mode.')}`;
    return decision ? `${label} · ${t(sshMessages[decision])}` : undefined;
  }

  const label = `${t('Approval mode')}: ${t(current.label)}`;
  return <ActionMenu className="chat-permission-trigger" menuClassName="chat-permission-menu"
    label={label} tooltip={sshTooltip(value, label)} icon={APPROVAL_ICONS[current.id]} text={t(current.label)}
    danger={value === 'full'} actions={APPROVAL_OPTIONS.map(option => ({
      label: t(option.label),
      tooltip: sshTooltip(option.id, t(option.label)),
      icon: APPROVAL_ICONS[option.id],
      onClick: () => onChange(option.id),
      selected: value === option.id,
      danger: option.id === 'full',
    }))} />;
}
