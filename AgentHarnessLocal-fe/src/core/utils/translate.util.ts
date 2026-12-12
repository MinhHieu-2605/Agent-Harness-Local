// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Bảng dịch tĩnh, chỉ có English và Tiếng Việt ===
import vietnamese from '../../config/vi.locale.json';
import type { UiLanguage } from '../../config/appearance.config';

// === [TẦNG 9 - HÀM TIỆN ÍCH THUẦN TÚY]: Không dịch tên dự án, đường dẫn hoặc nội dung người dùng ===
export function translate(text: string, language: UiLanguage) {
  return language === 'vi' && Object.hasOwn(vietnamese,text) ? (vietnamese as Record<string,string>)[text] : text;
}
