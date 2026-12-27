// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Màu giao diện đã được chuẩn hóa thành HEX RGB ===
import type {ThemePalette} from '../../config/appearance.config';

// === [TẦNG 9 - HÀM TIỆN ÍCH THUẦN TÚY]: Tính màu bề mặt và độ tương phản ===
const WHITE = '#ffffff';
const BLACK = '#000000';
const MIN_CONTRAST = 4.5;

function channels(hex: string) {
  return [1, 3, 5].map(offset => Number.parseInt(hex.slice(offset, offset + 2), 16));
}

function luminance(hex: string) {
  const [red, green, blue] = channels(hex).map(channel => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return red * 0.2126 + green * 0.7152 + blue * 0.0722;
}

export function contrastRatio(first: string, second: string) {
  const a = luminance(first);
  const b = luminance(second);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

export function mixPaletteColor(base: string, color: string, amount: number) {
  const target = channels(color);
  return '#' + channels(base).map((channel, index) =>
    Math.round(channel + (target[index] - channel) * amount).toString(16).padStart(2, '0')).join('');
}

export function readableOnBackground(color: string, background: string) {
  if (contrastRatio(color, background) >= MIN_CONTRAST) return color;
  const target = foreground(background);
  let low = 0;
  let high = 1;
  for (let step = 0; step < 12; step++) {
    const mid = (low + high) / 2;
    if (contrastRatio(mixPaletteColor(color, target, mid), background) >= MIN_CONTRAST) high = mid;
    else low = mid;
  }
  return mixPaletteColor(color, target, high);
}

function foreground(background: string) {
  return contrastRatio(WHITE, background) >= contrastRatio(BLACK, background) ? WHITE : BLACK;
}

export function paletteScheme(background: string) {
  return foreground(background) === WHITE ? 'dark' : 'light';
}

export function buildPalette({background, primary, accent}: ThemePalette) {
  const text = foreground(background);
  const dark = text === WHITE;
  const backdrop = dark ? BLACK : WHITE;
  const flat = (amount: number) => {
    const sample = mixPaletteColor(background, text, amount);
    return contrastRatio(sample, text) >= MIN_CONTRAST ? sample : mixPaletteColor(background, backdrop, amount);
  };
  const sidebar = mixPaletteColor(background, backdrop, 0.13);
  const panel = flat(0.05);
  const composer = flat(0.08);
  const hover = flat(0.11);
  const surfaces = [background, sidebar, panel, composer, hover];
  const readable = (color: string) => {
    for (let amount = 0; amount < 1; amount += 0.1) {
      const sample = mixPaletteColor(color, text, amount);
      if (surfaces.every(surface => contrastRatio(sample, surface) >= MIN_CONTRAST)) return sample;
    }
    return text;
  };
  const activeSample = mixPaletteColor(sidebar, primary, 0.25);
  const active = contrastRatio(activeSample, text) >= MIN_CONTRAST ? activeSample : hover;
  const selection = mixPaletteColor(background, primary, 0.45);
  const primaryText = foreground(primary);
  const primaryHover = mixPaletteColor(primary, primaryText === WHITE ? BLACK : WHITE, 0.13);

  return {
    '--color-bg': background,
    '--color-sidebar': sidebar,
    '--color-navigation-bg': mixPaletteColor(background, backdrop, 0.24),
    '--color-surface-raised': panel,
    '--color-composer-bg': composer,
    '--color-border': flat(0.24),
    '--color-hover': hover,
    '--color-text': text,
    '--color-secondary': readable(mixPaletteColor(background, text, 0.76)),
    '--color-navigation-icon': text,
    '--color-accent': primary,
    '--color-accent-text': readable(primary),
    '--color-accent-secondary': accent,
    '--color-accent-secondary-text': readable(accent),
    '--color-focus': readable(primary),
    '--color-active-bg': active,
    '--color-active-text': text,
    '--color-selection-bg': selection,
    '--color-selection-text': foreground(selection),
    '--color-button-primary-bg': primary,
    '--color-button-primary-text': primaryText,
    '--color-button-primary-hover': primaryHover,
    '--color-chat-continue-bg': active,
    '--color-chat-continue-text': text,
    '--color-tooltip-bg': panel,
    '--color-tooltip-text': text,
    '--color-image-checker': composer,
    '--color-danger': readable(dark ? '#ff817a' : '#bf1d17'),
    '--color-warning': readable(dark ? '#f1cb69' : '#805b00'),
    '--color-success': readable(dark ? '#a3c990' : '#29663b'),
  };
}
