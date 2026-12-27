// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Kiểu và giá trị mặc định ===
import { DEFAULT_APPEARANCE, UI_FONT_OPTIONS, UI_FONT_SIZE_OPTIONS } from '../../config/appearance.config';
import type { AppearancePreferences, ThemePalette } from '../../config/appearance.config';

// === [TẦNG 9 - HÀM TIỆN ÍCH THUẦN TÚY]: Chuẩn hóa dữ liệu trước khi áp dụng ===
export function isTime(value: unknown): value is string { return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value); }
export function isValidSchedule(day: string, night: string) { return isTime(day) && isTime(night) && day !== night; }
export function normalizeDiffColor(value: unknown): string | null {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : null;
}
export function normalizeHexInput(value: string): string | null {
  const hex = value.trim();
  return normalizeDiffColor(hex.startsWith('#') ? hex : `#${hex}`);
}
function normalizePalette(value: unknown): ThemePalette | null {
  if (!value || typeof value !== 'object') return null;
  const data = value as Partial<ThemePalette>;
  const background = normalizeDiffColor(data.background);
  const primary = normalizeDiffColor(data.primary);
  const accent = normalizeDiffColor(data.accent);
  return background && primary && accent ? {background, primary, accent} : null;
}
export function normalizeAppearance(value: unknown): AppearancePreferences {
  const data = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  const dayStart = isTime(data.dayStart) ? data.dayStart : DEFAULT_APPEARANCE.dayStart;
  const nightStart = isTime(data.nightStart) ? data.nightStart : DEFAULT_APPEARANCE.nightStart;
  const uiFont = UI_FONT_OPTIONS.find(option => option.value === data.uiFont)?.value ?? DEFAULT_APPEARANCE.uiFont;
  const uiFontSize = UI_FONT_SIZE_OPTIONS.find(size => size === data.uiFontSize) ?? DEFAULT_APPEARANCE.uiFontSize;
  return {
    uiFont, uiFontSize,
    lightPalette: normalizePalette(data.lightPalette),
    darkPalette: normalizePalette(data.darkPalette),
    diffAddColor:normalizeDiffColor(data.diffAddColor), diffRemoveColor:normalizeDiffColor(data.diffRemoveColor),
    xmlTagColor: normalizeDiffColor(data.xmlTagColor),
    memoryCardColor: normalizeDiffColor(data.memoryCardColor),
    memoryStoreCardColor: normalizeDiffColor(data.memoryStoreCardColor),
    memoryBeforeColor: normalizeDiffColor(data.memoryBeforeColor),
    memoryAfterColor: normalizeDiffColor(data.memoryAfterColor),
    memoryOverlay: typeof data.memoryOverlay === 'boolean' ? data.memoryOverlay : DEFAULT_APPEARANCE.memoryOverlay,
    executionMemoryOverlay: typeof data.executionMemoryOverlay === 'boolean' ? data.executionMemoryOverlay : DEFAULT_APPEARANCE.executionMemoryOverlay,
    memoryStoreAutoContrast: typeof data.memoryStoreAutoContrast === 'boolean' ? data.memoryStoreAutoContrast : DEFAULT_APPEARANCE.memoryStoreAutoContrast,
    executionMemoryAutoContrast: typeof data.executionMemoryAutoContrast === 'boolean' ? data.executionMemoryAutoContrast : DEFAULT_APPEARANCE.executionMemoryAutoContrast,
    memoryStoreJsonFormat: data.memoryStoreJsonFormat === 'pretty' ? 'pretty' : DEFAULT_APPEARANCE.memoryStoreJsonFormat,
    executionMemoryJsonFormat: data.executionMemoryJsonFormat === 'pretty' ? 'pretty' : DEFAULT_APPEARANCE.executionMemoryJsonFormat,
    executionBeforeColor: normalizeDiffColor(data.executionBeforeColor),
    executionAfterColor: normalizeDiffColor(data.executionAfterColor),
    motion:data.motion==='full'||data.motion==='reduced'||data.motion==='off'?data.motion:DEFAULT_APPEARANCE.motion,
    frameRate:data.frameRate===30||data.frameRate===60||data.frameRate===120?data.frameRate:DEFAULT_APPEARANCE.frameRate,
    theme: ['light','dark','system','scheduled'].includes(String(data.theme)) ? data.theme as AppearancePreferences['theme'] : 'dark',
    language: data.language === 'vi' ? 'vi' : 'en',
    ...(isValidSchedule(dayStart,nightStart) ? {dayStart,nightStart} : {dayStart:DEFAULT_APPEARANCE.dayStart,nightStart:DEFAULT_APPEARANCE.nightStart}),
  };
}
export function resolveTheme(preferences: AppearancePreferences, systemDark: boolean, now = new Date()): 'light' | 'dark' {
  if (preferences.theme === 'system') return systemDark ? 'dark' : 'light';
  if (preferences.theme !== 'scheduled') return preferences.theme;
  const minutes = (time: string) => Number(time.slice(0,2))*60+Number(time.slice(3));
  const current = now.getHours()*60+now.getMinutes(), day = minutes(preferences.dayStart), night = minutes(preferences.nightStart);
  return (day < night ? current >= day && current < night : current >= day || current < night) ? 'light' : 'dark';
}
