// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Registry component cho toàn bộ icon ===
import type { ComponentType, SVGProps } from 'react';
import type { IconName } from '../../config/navigation.config';
import { ICONS } from '../../assets/icons';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Registry chỉ cấp tài nguyên; CSS chung quyết định cách hiển thị ===
interface IconProps {
  name: IconName;
  className?: string;
}
interface IconAsset {
  readonly id: IconName;
  readonly component: ComponentType<SVGProps<SVGSVGElement>>;
}
const ICON_ASSETS: Record<IconName, IconAsset> = ICONS;

export function Icon({ name, className = '' }: IconProps) {
  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Tra ID và component từ registry ===
  const asset = ICON_ASSETS[name];
  const IconComponent = asset.component;
  const iconClassName = `icon icon--${asset.id} ${className}`;

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Mọi icon đều render component TSX từ registry ===
  return <IconComponent className={iconClassName} />;
}
