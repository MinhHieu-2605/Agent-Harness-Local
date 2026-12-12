// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Link điều hướng, cấu hình và biểu tượng giao diện ===
import { useTranslation } from '../../effects/useTranslation.effect';
import { Link } from 'react-router-dom';
import type { NavigationItem } from '../../config/navigation.config';
import { Icon } from '../ui/Icon';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Nhận cấu hình và trạng thái từ layout qua props ===
interface NavigationLinkProps {
  item: NavigationItem;
  isActive: boolean;
}

interface MainNavigationProps {
  items: readonly NavigationItem[];
  currentPath: string;
}

function NavigationLink({ item, isActive }: NavigationLinkProps) {
  const t = useTranslation();
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Hiển thị liên kết và trạng thái trang hiện tại ===
  return (
    <Link className={`navigation-link${isActive ? ' is-active' : ''}`} to={item.path} aria-label={t(item.label)} data-tooltip={t(item.label)} aria-current={isActive ? 'page' : undefined}>
      <Icon name={item.icon} />
    </Link>
  );
}

export function MainNavigation({ items, currentPath }: MainNavigationProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Ngôn ngữ giao diện dùng chung ===
  const t = useTranslation();
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Nhân bản component liên kết từ cấu hình ===
  return (
    <nav id="primary-navigation" className="main-navigation" aria-label={t("Main navigation")}>
      <div className="navigation-items">
        {items.map((item) => <NavigationLink key={item.path} item={item} isActive={item.path === currentPath} />)}
      </div>
    </nav>
  );
}
