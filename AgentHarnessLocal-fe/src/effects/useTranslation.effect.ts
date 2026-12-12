// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Context ngôn ngữ chỉ phục vụ hiển thị ===
import { createContext, useContext } from 'react';
import type { UiLanguage } from '../config/appearance.config';
import { translate } from '../core/utils/translate.util';
export const UiLanguageContext = createContext<UiLanguage>('en');
export function useTranslation() {
  const language = useContext(UiLanguageContext);
  return (text: string) => translate(text,language);
}
