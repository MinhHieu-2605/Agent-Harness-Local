// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Phép tính vị trí thuần, không đọc DOM ===
import { TOOLTIP_CONFIG } from '../../config/tooltip.config';
// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Chỉ nhận số đo từ effect ===
interface Anchor { left: number; top: number; bottom: number; width: number; }
interface Size { width: number; height: number; }
// === [TẦNG 9 - HÀM TIỆN ÍCH THUẦN TÚY]: Ưu tiên trên icon, giới hạn lề viewport ===
export function getTooltipPosition(anchor: Anchor, box: Size, viewport: Size) {
  const { edge, gap } = TOOLTIP_CONFIG;
  const x = Math.max(edge, Math.min(anchor.left + (anchor.width - box.width) / 2, viewport.width - box.width - edge));
  const above = anchor.top - gap - box.height;
  const y = Math.max(edge, Math.min(above >= edge ? above : anchor.bottom + gap, viewport.height - box.height - edge));
  return { x, y };
}
