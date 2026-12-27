// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Tương tác hệ thống và DOM, không ghi dữ liệu nghiệp vụ ===
import { setUiMotionPreference } from './uiMotion.effect';
import { applyUiFrameRate } from './uiFrameRate.effect';
import { useEffect } from 'react';
import type { AppearancePreferences } from '../config/appearance.config';
import { PALETTE_KEYS, THEME_CLOCK_INTERVAL_MS } from '../config/appearance.config';
import { resolveTheme } from '../core/utils/appearance.util';
import { memoryContrastProperties } from './memoryContrast.effect';
import { buildPalette, paletteScheme } from '../core/utils/themePalette.util';

export function useAppearanceEffect(preferences: AppearancePreferences) {
  // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Áp dụng ngay, đồng bộ OS và giờ sau khi máy thức dậy ===
  useEffect(()=>{
    const system=window.matchMedia('(prefers-color-scheme: dark)');
    const bridge=window.desktop;
    let disposed=false,request=0;
    let nativeTheme: 'light'|'dark'|undefined;
    const root = document.documentElement;
    let appliedTokens: Record<string, string> = {};
    let appliedMode: 'light' | 'dark' | undefined;
    const clearPalette = () => {
      for (const token of Object.keys(appliedTokens)) root.style.removeProperty(token);
      delete root.dataset.themePalette;
    };
    const apply = () => {
      const mode = resolveTheme(preferences, nativeTheme ? nativeTheme === 'dark' : system.matches);
      if (mode === appliedMode) return;
      appliedMode = mode;
      clearPalette();
      const palette = preferences[PALETTE_KEYS[mode]];
      appliedTokens = palette ? buildPalette(palette) : {};
      for (const [token, value] of Object.entries(appliedTokens)) root.style.setProperty(token, value);
      root.dataset.theme = palette ? paletteScheme(palette.background) : mode;
      if (palette) root.dataset.themePalette = Object.values(palette).join('/');
      const memoryColors = memoryContrastProperties(root, preferences);
      for (const [token, value] of Object.entries(memoryColors)) root.style.setProperty(token, value);
      Object.assign(appliedTokens, memoryColors);
      root.lang = preferences.language;
    };
    const refresh=()=>{
      apply();
      if(preferences.theme!=='system' || !bridge?.getSystemTheme)return;
      const current=++request;
      void bridge.getSystemTheme().then(theme=>{if(!disposed && current===request && (theme==='light'||theme==='dark')){nativeTheme=theme;apply();}}).catch(()=>{});
    };
    applyUiFrameRate(preferences.frameRate);setUiMotionPreference(preferences.motion);
    refresh();system.addEventListener('change',refresh);window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);
    const stop=preferences.theme==='system' ? bridge?.onSystemThemeChanged?.(refresh) : undefined;
    const timer=preferences.theme==='scheduled' || (preferences.theme==='system' && bridge?.getSystemTheme) ? window.setInterval(refresh,THEME_CLOCK_INTERVAL_MS) : undefined;
    return ()=>{disposed=true;stop?.();system.removeEventListener('change',refresh);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);window.clearInterval(timer);clearPalette();};
  },[preferences]);

  const { uiFont, uiFontSize, diffAddColor, diffRemoveColor, xmlTagColor, memoryCardColor, memoryStoreCardColor, memoryBeforeColor, memoryAfterColor, executionBeforeColor, executionAfterColor, memoryOverlay, executionMemoryOverlay } = preferences;
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.uiFont = uiFont;
    root.style.setProperty('--ui-font-size', `${uiFontSize}px`);
    return () => {
      delete root.dataset.uiFont;
      root.style.removeProperty('--ui-font-size');
    };
  }, [uiFont, uiFontSize]);
  useEffect(() => {
    const style = document.documentElement.style;
    if (diffAddColor) style.setProperty('--custom-diff-add', diffAddColor);
    if (diffRemoveColor) style.setProperty('--custom-diff-remove', diffRemoveColor);
    if (xmlTagColor) style.setProperty('--custom-xml-tag', xmlTagColor);
    if (memoryCardColor) style.setProperty('--custom-memory-card', memoryCardColor);
    if (memoryStoreCardColor) style.setProperty('--custom-memory-store-card', memoryStoreCardColor);
    if (memoryBeforeColor) style.setProperty('--custom-memory-before', memoryBeforeColor);
    if (memoryAfterColor) style.setProperty('--custom-memory-after', memoryAfterColor);
    if (executionBeforeColor) style.setProperty('--custom-execution-before', executionBeforeColor);
    if (executionAfterColor) style.setProperty('--custom-execution-after', executionAfterColor);
    return () => {
      style.removeProperty('--custom-diff-add');
      style.removeProperty('--custom-diff-remove');
      style.removeProperty('--custom-xml-tag');
      style.removeProperty('--custom-memory-card');
      style.removeProperty('--custom-memory-store-card');
      style.removeProperty('--custom-memory-before');
      style.removeProperty('--custom-memory-after');
      style.removeProperty('--custom-execution-before');
      style.removeProperty('--custom-execution-after');
    };
  }, [diffAddColor, diffRemoveColor, xmlTagColor, memoryCardColor, memoryStoreCardColor, memoryBeforeColor, memoryAfterColor, executionBeforeColor, executionAfterColor]);
  useEffect(() => {
    const root = document.documentElement;
    root.toggleAttribute('data-memory-overlay', memoryOverlay);
    root.toggleAttribute('data-execution-memory-overlay', executionMemoryOverlay);
    return () => {
      root.removeAttribute('data-memory-overlay');
      root.removeAttribute('data-execution-memory-overlay');
    };
  }, [memoryOverlay, executionMemoryOverlay]);
}
