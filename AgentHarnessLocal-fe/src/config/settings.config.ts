// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Kiểu icon dùng chung, không có phụ thuộc runtime ===
import type { ApprovalMode } from './chat.config';
import type { IconName } from './navigation.config';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Danh mục cài đặt cho ứng dụng local ===
export const SETTINGS_GROUPS = ['Application', 'Data & privacy', 'Apex Local'] as const;
export const SETTINGS_SECTIONS = [
  { id: 'general', label: 'General', icon: 'settings', group: 'Application' },
  { id: 'appearance', label: 'Appearance', icon: 'sun', group: 'Application' },
  { id: 'personalization', label: 'Personalization', icon: 'palette', group: 'Application' },
  { id: 'models', label: 'Models', icon: 'chip', group: 'Application' },
  { id: 'permissions', label: 'Permissions', icon: 'shield', group: 'Application' },
  { id: 'shortcuts', label: 'Keyboard shortcuts', icon: 'keyboard', group: 'Application' },
  { id: 'storage', label: 'Storage', icon: 'device-storage', group: 'Data & privacy' },
  { id: 'about', label: 'About', icon: 'info', group: 'Apex Local' },
] as const satisfies readonly { id: string; label: string; icon: IconName; group: typeof SETTINGS_GROUPS[number] }[];
export type SettingsSectionId = typeof SETTINGS_SECTIONS[number]['id'];

export const SSH_BACKGROUND_OPTIONS = [
  { value: 'all', label: 'Keep all' },
  { value: 'off', label: 'Off' },
  { value: 'selected', label: 'Choose servers' },
] as const;
export interface SshBackgroundPreference {
  mode: typeof SSH_BACKGROUND_OPTIONS[number]['value'];
  profileIds: string[];
}
export const DEFAULT_SSH_BACKGROUND: SshBackgroundPreference = { mode: 'all', profileIds: [] };

export const MODELS_SETTINGS_ROUTE='/settings?section=models';
export const COLAB_RECONNECT_ROUTE=`${MODELS_SETTINGS_ROUTE}&focus=colab`;

export const APPROVAL_POLICY_ROWS = [
  { action: 'Read, list and search project files', ask: 'Allowed', assisted: 'Allowed', full: 'Allowed' },
  { action: 'Create folders, create and edit files', ask: 'Approval required', assisted: 'Allowed', full: 'Allowed' },
  { action: 'Delete files', ask: 'Approval required', assisted: 'Approval required', full: 'Allowed' },
  { action: 'Run commands in the offline box', ask: 'Approval required', assisted: 'Allowed', full: 'Allowed' },
  { action: 'Access outside the project, host shell or network', ask: 'Blocked', assisted: 'Blocked', full: 'Blocked' },
] as const satisfies readonly ({ action: string } & Record<ApprovalMode, 'Allowed' | 'Approval required' | 'Blocked'>)[];

export const DIFF_COLOR_FIELDS = [
  {key:'diffAddColor', label:'Added lines', inputLabel:'Hex color for added lines', pickerLabel:'Choose color for added lines', defaultToken:'--color-code-number'},
  {key:'diffRemoveColor', label:'Removed lines', inputLabel:'Hex color for removed lines', pickerLabel:'Choose color for removed lines', defaultToken:'--color-danger'},
] as const;

export const XML_COLOR_FIELD = {
  key: 'xmlTagColor', label: 'XML tag color', inputLabel: 'Hex color for XML tags', pickerLabel: 'Choose color for XML tags', defaultToken: '--color-code-type',
} as const;

export const EXECUTION_MEMORY_COLOR_FIELD = {
  key: 'memoryCardColor', label: 'JSON key color', inputLabel: 'Hex color for execution memory cards', pickerLabel: 'Choose execution memory card color', defaultToken: '--color-memory-execution',
} as const;

export const MEMORY_STORE_COLOR_FIELD = {
  key: 'memoryStoreCardColor', label: 'JSON key color', inputLabel: 'Hex color for memory store cards', pickerLabel: 'Choose memory store card color', defaultToken: '--color-memory-store',
} as const;

export const MEMORY_OVERLAY_COLOR_FIELDS = [
  {key:'memoryBeforeColor', label:'Memory before', inputLabel:'Hex color for before overlay', pickerLabel:'Choose before overlay color', defaultToken:'--color-memory-store-before'},
  {key:'memoryAfterColor', label:'Memory after', inputLabel:'Hex color for after overlay', pickerLabel:'Choose after overlay color', defaultToken:'--color-memory-store-after'},
] as const;

export const EXECUTION_OVERLAY_COLOR_FIELDS = [
  {...MEMORY_OVERLAY_COLOR_FIELDS[0], key:'executionBeforeColor', defaultToken:'--color-memory-execution-before'},
  {...MEMORY_OVERLAY_COLOR_FIELDS[1], key:'executionAfterColor', defaultToken:'--color-memory-execution-after'},
] as const;

export const DIFF_COLOR_PALETTE = [
  '#90bdf5', '#96dbce', '#b5cea8', '#f1cb69', '#ff817a', '#e999df',
  '#5a9de6', '#54b8aa', '#70b87b', '#f7a95b', '#ec6868', '#b88be9',
  '#216bc8', '#16877c', '#376b28', '#a56004', '#bf1d17', '#9c218e',
  '#eef2f8', '#c7d1df', '#9da9b8', '#788495', '#4a5361', '#262c35',
] as const;

export const DIFF_COLOR_PREVIEW = `--- a/example.ts
+++ b/example.ts
@@ -1,7 +1,7 @@
 const article = {
-  title: "Draft",
-  status: "pending",
-  summary: "Waiting for a source",
+  title: "Source review",
+  status: "published",
+  summary: "Verified against the source",
   language: "en",
 };
 export { article };
`;
