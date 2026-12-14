import type { IconName } from './navigation.config';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Nhóm và nhãn trong danh mục skill ===
export const LIBRARY_GROUPS = [
  { id: 'all', label: 'All skills', icon: 'library' },
  { id: 'frontend', label: 'Frontend', icon: 'web-layout' },
  { id: 'backend', label: 'Backend', icon: 'server-stack' },
  { id: 'security', label: 'Security', icon: 'shield' },
] as const;

export const LIBRARY_SKILL_TITLES: Readonly<Record<string, string>> = {
  'frontend/frontend-folder-architecture': 'Frontend folder architecture',
  'frontend/ui-components': 'Shared UI components',
};

export const LIBRARY_SKILL_ICONS: Readonly<Partial<Record<string, IconName>>> = {
  'frontend/frontend-folder-architecture': 'branch',
  'frontend/ui-components': 'web-layout',
};
