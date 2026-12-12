// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Ảnh PNG do WebKit lấy từ favicon của website ===
import { useState } from 'react';
import { BROWSER_FAVICON_PREFIX } from '../../config/browser.config';
import { Icon } from '../ui/Icon';
// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Không tải logo qua dịch vụ bên thứ ba ===
interface BrowserFaviconProps { favicon?:string|null; }
export function BrowserFavicon({favicon}:BrowserFaviconProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Ảnh lỗi có fallback và thử lại khi URL ảnh đổi ===
  const [failed,setFailed]=useState<string|null>(null);
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Tab trống hoặc website không có favicon dùng icon chung ===
  if(!favicon?.startsWith(BROWSER_FAVICON_PREFIX)||failed===favicon)return <Icon name="language" />;
  return <img className="browser-favicon" src={favicon} alt="" aria-hidden="true" draggable={false} onError={()=>setFailed(favicon)} />;
}
