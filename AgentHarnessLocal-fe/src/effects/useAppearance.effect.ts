// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Tương tác hệ thống và DOM, không ghi dữ liệu nghiệp vụ ===
import { setUiMotionPreference } from './uiMotion.effect';
import { applyUiFrameRate } from './uiFrameRate.effect';
import { useEffect } from 'react';
import type { AppearancePreferences } from '../config/appearance.config';
import { THEME_CLOCK_INTERVAL_MS } from '../config/appearance.config';
import { resolveTheme } from '../core/utils/appearance.util';

export function useAppearanceEffect(preferences: AppearancePreferences) {
  // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Áp dụng ngay, đồng bộ OS và giờ sau khi máy thức dậy ===
  useEffect(()=>{
    const system=window.matchMedia('(prefers-color-scheme: dark)');
    const bridge=window.desktop;
    let disposed=false,request=0;
    let nativeTheme: 'light'|'dark'|undefined;
    const apply=()=>{document.documentElement.dataset.theme=resolveTheme(preferences,nativeTheme ? nativeTheme==='dark' : system.matches);document.documentElement.lang=preferences.language;};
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
    return ()=>{disposed=true;stop?.();system.removeEventListener('change',refresh);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);window.clearInterval(timer);};
  },[preferences]);

  const { uiFont, uiFontSize, diffAddColor, diffRemoveColor } = preferences;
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
    return () => {
      style.removeProperty('--custom-diff-add');
      style.removeProperty('--custom-diff-remove');
    };
  }, [diffAddColor, diffRemoveColor]);
}
