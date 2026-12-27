import type { AppearancePreferences } from '../config/appearance.config';
import { normalizeHexInput } from '../core/utils/appearance.util';
import { mixPaletteColor, readableOnBackground } from '../core/utils/themePalette.util';

export function memoryContrastProperties(root: HTMLElement, preferences: AppearancePreferences) {
  const style = getComputedStyle(root);
  function hex(token: string) {
    return normalizeHexInput(style.getPropertyValue(token).trim());
  }
  const base = hex('--color-bg');
  const properties: Record<string, string> = {};
  if (!base) return properties;

  const sharedText = {
    text: hex('--color-text'),
    string: hex('--color-code-attribute'),
    number: hex('--color-code-number'),
    literal: hex('--color-code-keyword'),
  };
  const beforeOpacity = Number.parseFloat(style.getPropertyValue('--memory-before-opacity')) / 100;
  const afterOpacity = Number.parseFloat(style.getPropertyValue('--memory-after-opacity')) / 100;
  const groups = [
    {
      kind: 'store', automatic: preferences.memoryStoreAutoContrast, overlay: preferences.memoryOverlay,
      key: preferences.memoryStoreCardColor ?? hex('--color-memory-store'),
      before: preferences.memoryBeforeColor ?? hex('--color-memory-store-before'),
      after: preferences.memoryAfterColor ?? hex('--color-memory-store-after'),
    },
    {
      kind: 'execution', automatic: preferences.executionMemoryAutoContrast, overlay: preferences.executionMemoryOverlay,
      key: preferences.memoryCardColor ?? hex('--color-memory-execution'),
      before: preferences.executionBeforeColor ?? hex('--color-memory-execution-before'),
      after: preferences.executionAfterColor ?? hex('--color-memory-execution-after'),
    },
  ];
  for (const { kind, automatic, overlay, key, before, after } of groups) {
    if (!automatic) continue;
    const palettes = {
      base,
      input: overlay && before && Number.isFinite(beforeOpacity) ? mixPaletteColor(base, before, beforeOpacity) : base,
      output: overlay && after && Number.isFinite(afterOpacity) ? mixPaletteColor(base, after, afterOpacity) : base,
    };
    for (const [flow, background] of Object.entries(palettes)) {
      for (const [token, color] of Object.entries({ key, ...sharedText })) {
        if (color) properties[`--memory-auto-${kind}-${flow}-${token}`] = readableOnBackground(color, background);
      }
    }
  }
  return properties;
}
