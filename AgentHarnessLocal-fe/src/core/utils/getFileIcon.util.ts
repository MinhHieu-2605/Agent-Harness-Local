// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Ánh xạ tĩnh; không đọc nội dung hoặc filesystem ===
import { FILE_ICONS_BY_EXTENSION, FILE_ICONS_BY_NAME } from '../../config/file-icons.config';
import type { IconName } from '../../config/navigation.config';

// === [TẦNG 9 - HÀM TIỆN ÍCH THUẦN TÚY]: Tên đầy đủ trước, đuôi file sau, cuối cùng fallback ===
export function getFileIcon(path: string): IconName {
  const name = path.replace(/\\/g, '/').split('/').pop()?.toLowerCase() ?? '';
  if (Object.hasOwn(FILE_ICONS_BY_NAME, name)) return FILE_ICONS_BY_NAME[name as keyof typeof FILE_ICONS_BY_NAME];
  if (name.startsWith('dockerfile.')) return 'file-docker';
  if (name === '.env' || name.startsWith('.env.')) return 'file-config';
  const dot = name.lastIndexOf('.');
  const extension = dot > 0 ? name.slice(dot + 1) : '';
  return Object.hasOwn(FILE_ICONS_BY_EXTENSION, extension) ? FILE_ICONS_BY_EXTENSION[extension as keyof typeof FILE_ICONS_BY_EXTENSION] : 'file';
}
