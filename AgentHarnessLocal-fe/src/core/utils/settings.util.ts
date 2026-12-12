// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Danh mục tĩnh của Settings ===
import { SETTINGS_SECTIONS } from '../../config/settings.config';

// === [TẦNG 9 - HÀM TIỆN ÍCH THUẦN TÚY]: URL thiếu hoặc sai mục sẽ trở về General ===
export function getSettingsSection(id: string | null) {
  return SETTINGS_SECTIONS.find((section) => section.id === id) ?? SETTINGS_SECTIONS[0];
}
