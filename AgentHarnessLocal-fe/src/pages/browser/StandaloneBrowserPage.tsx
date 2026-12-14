// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Cửa sổ trình duyệt độc lập không khởi tạo phiên chat hoặc cây tệp ===
import { useBrowserPreview } from '../../core/hooks/useBrowserPreview.hook';
import { BrowserWindow } from '../../components/shared/BrowserWindow';
import { TooltipLayer } from '../../components/ui/TooltipLayer';
// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Cửa sổ độc lập tiếp quản trình duyệt đang chạy ===
const BROWSER_ACTIVE = true;
const BROWSER_STANDALONE = true;

export function StandaloneBrowserPage() {
  // === [TẦNG 3 - BỐI CẢNH HỆ THỐNG & STORE]: Nhận lại webview đã được native chuyển cửa sổ ===
  const browser=useBrowserPreview(BROWSER_ACTIVE, BROWSER_STANDALONE);
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Khung tràn cửa sổ, không lồng thêm giao diện chính ===
  return <div className="standalone-browser-root"><BrowserWindow active browser={browser} standalone /><TooltipLayer /></div>;
}
