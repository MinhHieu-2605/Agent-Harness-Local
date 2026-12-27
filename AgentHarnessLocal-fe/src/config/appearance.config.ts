// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Lựa chọn giao diện và ngôn ngữ được hỗ trợ ===
export type ThemeMode = 'light' | 'dark' | 'system' | 'scheduled';
export type UiMotion = 'full'|'reduced'|'off';
export type FrameRate = 30 | 60 | 120;
export type UiLanguage = 'en' | 'vi';
export const UI_FONT_OPTIONS = [
  { value: 'inter', label: 'Inter' },
  { value: 'system', label: 'System font' },
  { value: 'noto-sans', label: 'Noto Sans' },
  { value: 'liberation-sans', label: 'Liberation Sans' },
  { value: 'dejavu-serif', label: 'DejaVu Serif' },
] as const;
export const UI_FONT_SIZE_OPTIONS = [12, 14, 16, 18] as const;
export type UiFont = typeof UI_FONT_OPTIONS[number]['value'];
export type UiFontSize = typeof UI_FONT_SIZE_OPTIONS[number];
export interface DiffColors {diffAddColor: string | null; diffRemoveColor: string | null;}
export const DEFAULT_DIFF_COLORS: DiffColors = {diffAddColor:null, diffRemoveColor:null};
export interface XmlColors {xmlTagColor: string | null}
export interface MemoryCardColors { memoryCardColor: string | null; memoryStoreCardColor: string | null; memoryBeforeColor: string | null; memoryAfterColor: string | null; executionBeforeColor: string | null; executionAfterColor: string | null }
export type PersonalizationColors = DiffColors & XmlColors & MemoryCardColors;
export const DEFAULT_XML_COLORS: XmlColors = {xmlTagColor: null};
export const DEFAULT_MEMORY_CARD_COLORS: MemoryCardColors = {memoryCardColor: null, memoryStoreCardColor: null, memoryBeforeColor: null, memoryAfterColor: null, executionBeforeColor: null, executionAfterColor: null};
export type PaletteMode = 'light' | 'dark';
export interface ThemePalette { background: string; primary: string; accent: string; }
export interface PalettePreferences {lightPalette: ThemePalette | null; darkPalette: ThemePalette | null;}
export const PALETTE_KEYS = {light: 'lightPalette', dark: 'darkPalette'} as const;
export const DEFAULT_PALETTES: Record<PaletteMode, ThemePalette> = {
  light: {background: '#f7f3fa', primary: '#7351cd', accent: '#e17acb'},
  dark: {background: '#201d2b', primary: '#7351cd', accent: '#e17acb'},
};
export type MemoryJsonFormat = 'raw' | 'pretty';
export interface AppearancePreferences extends PersonalizationColors, PalettePreferences { memoryOverlay: boolean; executionMemoryOverlay: boolean; memoryStoreAutoContrast: boolean; executionMemoryAutoContrast: boolean; memoryStoreJsonFormat: MemoryJsonFormat; executionMemoryJsonFormat: MemoryJsonFormat; theme: ThemeMode; language: UiLanguage; dayStart: string; nightStart: string; frameRate: FrameRate; motion:UiMotion; uiFont: UiFont; uiFontSize: UiFontSize; }
export const DEFAULT_APPEARANCE: AppearancePreferences = { ...DEFAULT_DIFF_COLORS, ...DEFAULT_XML_COLORS, ...DEFAULT_MEMORY_CARD_COLORS, memoryOverlay: true, executionMemoryOverlay: true, memoryStoreAutoContrast: true, executionMemoryAutoContrast: true, memoryStoreJsonFormat: 'raw', executionMemoryJsonFormat: 'raw', lightPalette: null, darkPalette: null, theme: 'dark', language: 'en', dayStart: '07:00', nightStart: '19:00', frameRate:60, motion:'full', uiFont: 'inter', uiFontSize: 14 };
export const THEME_OPTIONS = [{value:'light',label:'Light'},{value:'dark',label:'Dark'},{value:'system',label:'System'},{value:'scheduled',label:'Scheduled'}] as const;
export const LANGUAGE_OPTIONS = [{value:'en',label:'English'},{value:'vi',label:'Tiếng Việt'}] as const;
export const APPEARANCE_STORAGE_KEY = 'apex-local:appearance';
export const THEME_CLOCK_INTERVAL_MS = 15_000;

export const FRAME_RATE_OPTIONS=[{value:30,label:'Power saving'},{value:60,label:'Balanced'},{value:120,label:'High refresh rate'}] as const;
export const FRAME_REQUEST_ID_START=0x40000000;
export const FRAME_TIME_EPSILON_MS=0.05;

export const MOTION_OPTIONS=[{value:'full',label:'Full'},{value:'reduced',label:'Reduced'},{value:'off',label:'Off'}] as const;
