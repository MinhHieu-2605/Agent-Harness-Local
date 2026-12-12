// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Hai nhóm icon thuần hiển thị ===
import { MAIN_NAVIGATION_ICONS } from './MainnavigationBar';
import { TOOL_ICONS } from './Tools';
import { FILE_TYPE_ICONS } from './FileTypes';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Registry chung ánh xạ mọi ID sang component ===
export const ICONS = {
  ...MAIN_NAVIGATION_ICONS,
  ...TOOL_ICONS,
  ...FILE_TYPE_ICONS,
} as const;
