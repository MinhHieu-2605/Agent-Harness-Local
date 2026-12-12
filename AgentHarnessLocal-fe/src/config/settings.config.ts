// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Kiểu icon dùng chung, không có phụ thuộc runtime ===
import type { IconName } from './navigation.config';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Danh mục cài đặt cho ứng dụng local ===
export const SETTINGS_GROUPS = ['Application', 'Data & privacy', 'Apex Local'] as const;
export const SETTINGS_SECTIONS = [
  { id: 'general', label: 'General', icon: 'settings', group: 'Application' },
  { id: 'appearance', label: 'Appearance', icon: 'sparkles', group: 'Application' },
  { id: 'models', label: 'Models', icon: 'file-code', group: 'Application' },
  { id: 'permissions', label: 'Permissions', icon: 'shield', group: 'Application' },
  { id: 'shortcuts', label: 'Keyboard shortcuts', icon: 'window', group: 'Application' },
  { id: 'storage', label: 'Storage', icon: 'folder', group: 'Data & privacy' },
  { id: 'about', label: 'About', icon: 'file', group: 'Apex Local' },
] as const satisfies readonly { id: string; label: string; icon: IconName; group: typeof SETTINGS_GROUPS[number] }[];
export type SettingsSectionId = typeof SETTINGS_SECTIONS[number]['id'];

export const MODELS_SETTINGS_ROUTE='/settings?section=models';
