// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Điều phối tùy chọn chung ngoài router và cửa sổ chat tách ===
import { useEffect } from 'react';
import type { ReactNode } from 'react';
import { useAppearance } from '../core/hooks/useAppearance.hook';
import { startAppearance } from '../core/stores/appearance.store';
import { useAppearanceEffect } from '../effects/useAppearance.effect';
import { UiLanguageContext } from '../effects/useTranslation.effect';

export function AppearanceLayout({children}: {children: ReactNode}) {
  // === [TẦNG 3 - BỐI CẢNH HỆ THỐNG & STORE]: Khôi phục tùy chọn trước khi cho phép chỉnh ===
  const {preferences}=useAppearance();
  // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Dọn listener khi renderer được tháo ===
  useEffect(startAppearance,[]);
  useAppearanceEffect(preferences);
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Tất cả màn nhận cùng ngôn ngữ ===
  return <UiLanguageContext value={preferences.language}>{children}</UiLanguageContext>;
}
