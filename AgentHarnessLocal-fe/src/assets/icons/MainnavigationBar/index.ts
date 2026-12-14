// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Mỗi icon điều hướng là một component riêng ===
import { ColabIcon } from './ColabIcon';
import { HomeIcon } from './HomeIcon';
import { LibraryIcon } from './LibraryIcon';
import { SettingsIcon } from './SettingsIcon';
import { PanelIcon } from './PanelIcon';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Registry ID và component; không có state hoặc nghiệp vụ ===
export const MAIN_NAVIGATION_ICONS = {
  colab: { id: 'colab', component: ColabIcon },
  home: { id: 'home', component: HomeIcon },
  library: { id: 'library', component: LibraryIcon },
  settings: { id: 'settings', component: SettingsIcon },
  panel: { id: 'panel', component: PanelIcon },
} as const;
