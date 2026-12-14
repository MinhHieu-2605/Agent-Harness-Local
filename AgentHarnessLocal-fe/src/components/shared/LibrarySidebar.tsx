// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Thành phần nhóm dùng nút và icon hệ thống ===
import { LIBRARY_GROUPS } from '../../config/library.config';
import { useTranslation } from '../../effects/useTranslation.effect';
import { Icon } from '../ui/Icon';

interface LibrarySidebarProps {
  activeGroup: string;
  onSelectGroup: (group: string) => void;
}

export function LibrarySidebar({ activeGroup, onSelectGroup }: LibrarySidebarProps) {
  const t = useTranslation();
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Nhóm cùng kiểu với thanh Cài đặt ===
  return (
    <nav className="library-groups" aria-label={t('Skill groups')}>
      {LIBRARY_GROUPS.map(({ id, label, icon }) => (
        <button className={`settings-item${activeGroup === id ? ' is-active' : ''}`} type="button"
          key={id} aria-pressed={activeGroup === id} onClick={() => onSelectGroup(id)}>
          <Icon name={icon} />
          {t(label)}
        </button>
      ))}
    </nav>
  );
}
