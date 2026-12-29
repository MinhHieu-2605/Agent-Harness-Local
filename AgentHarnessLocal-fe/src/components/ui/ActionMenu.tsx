// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Menu nổi dùng chung, toàn bộ hành động nhận qua props ===
import { useId, useRef, useState } from 'react';
import type { CSSProperties, SyntheticEvent } from 'react';
import type { IconName } from '../../config/navigation.config';
import { useActionMenuKeyboard } from '../../effects/useActionMenuKeyboard.effect';
import { Icon } from './Icon';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Áp dụng cho dòng chat, dự án và các menu về sau ===
export interface MenuAction { id?: string; shortcut?: string; disabled?: boolean; label: string; tooltip?: string; icon: IconName; onClick?: () => void; children?: MenuAction[]; group?: string; danger?: boolean; warning?: boolean; selected?: boolean; }
interface ActionMenuProps { label: string; tooltip?: string; actions: MenuAction[]; className?: string; menuClassName?: string; icon?: IconName; text?: string; danger?: boolean; onOpenChange?: (open: boolean) => void; }
interface ActionMenuItemProps { groupName: string; action: MenuAction; onAction: (action: MenuAction) => void; }

function ActionMenuItem({ action, onAction, groupName }: ActionMenuItemProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Anchor riêng cho từng menu con ===
  const submenuId = useId();
  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Neo flyout, không đặt kích thước tại component ===
  const submenuAnchor = `--submenu-${submenuId.replace(/[^a-zA-Z0-9-]/g, '')}`;

  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Gửi hành động được chọn về menu ===
  function handleClick() {
    onAction(action);
  }

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Một mục menu nhận dữ liệu qua props ===
  if (action.children) return <div className="ui-menu-group">{action.group && <><hr role="separator" /><p className="ui-menu-group-label">{action.group}</p></>}<details className="ui-submenu" name={groupName}><summary className="ui-menu-item" data-tooltip={action.tooltip ?? action.label} style={{ anchorName: submenuAnchor } as CSSProperties}><Icon name={action.icon} /><span>{action.label}</span><Icon name="chevron" className="ui-submenu-chevron" /></summary><div className="ui-submenu-items" style={{ positionAnchor: submenuAnchor } as CSSProperties}>{action.children.map((child) => <ActionMenuItem key={child.id ?? child.label} action={child} onAction={onAction} groupName={groupName} />)}</div></details></div>;
  return <button className={`ui-menu-item${action.danger ? ' is-danger' : action.warning ? ' ui-text-warning' : ''}${action.selected ? ' is-selected' : ''}`} type="button" onClick={handleClick} disabled={action.disabled} data-shortcut={action.shortcut} aria-keyshortcuts={action.shortcut} data-tooltip={action.tooltip ?? action.label} aria-pressed={action.selected}><Icon name={action.icon} /><span>{action.label}</span>{action.shortcut && <kbd className="ui-menu-shortcut" aria-hidden="true">{action.shortcut}</kbd>}</button>;
}

export function ActionMenu({ label, tooltip, actions, className = '', menuClassName = '', icon = 'more', text, danger = false, onOpenChange }: ActionMenuProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: ID độc lập cho từng menu trên màn hình ===
  const [isOpen, setIsOpen] = useState(false);
  const menuId = useId();
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Neo menu trên lớp popover để không bị vùng cuộn cắt ===
  const triggerClass = text ? 'ui-menu-trigger' : 'ui-icon-button';
  const anchor = `--action-${menuId.replace(/[^a-zA-Z0-9-]/g, '')}`;

  // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Focus/phím tắt chỉ chạy khi mở menu ===
  useActionMenuKeyboard(menuRef, triggerRef, isOpen);

  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Đóng menu trước khi mở dialog hoặc thực hiện hành động ===
  function handleAction(action: MenuAction) {
    menuRef.current?.hidePopover();
    action.onClick?.();
  }

  function handleToggleMenu(event: SyntheticEvent<HTMLDivElement>) {
    const open = event.currentTarget.matches(':popover-open');
    setIsOpen(open);
    onOpenChange?.(open);
  }

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Lề/icon/chữ lấy từ shared-controls.css ===
  return <>
    <button ref={triggerRef} className={`${triggerClass}${danger ? ' is-danger' : ''} ${className}`} type="button" popoverTarget={menuId} style={{ anchorName: anchor } as CSSProperties} aria-label={label} data-tooltip={tooltip ?? label} aria-expanded={isOpen} aria-controls={menuId}><Icon name={icon} />{text && <span>{text}</span>}</button>
    <div ref={menuRef} id={menuId} popover="auto" onToggle={handleToggleMenu} className={`ui-action-menu${menuClassName ? ` ${menuClassName}` : ''}`} style={{ positionAnchor: anchor } as CSSProperties}>
      {actions.map((action) => <ActionMenuItem key={action.id ?? action.label} action={action} onAction={handleAction} groupName={menuId} />)}
    </div>
  </>;
}
