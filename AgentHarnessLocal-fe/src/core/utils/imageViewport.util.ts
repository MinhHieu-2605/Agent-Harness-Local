// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Chỉ phép tính tọa độ, không đọc DOM ===
import { IMAGE_VIEWPORT } from '../../config/image-viewport.config';
// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Tọa độ tính từ tâm viewport ===
export interface ImageViewport { scale: number; x: number; y: number; }
// === [TẦNG 9 - HÀM TIỆN ÍCH THUẦN TÚY]: Giữ pixel dưới con trỏ khi zoom ===
export function zoomImage(view: ImageViewport, point: { x: number; y: number }, delta: number): ImageViewport {
  const { minScale, maxScale, maxWheelDelta, wheelSpeed } = IMAGE_VIEWPORT;
  const scale = Math.max(minScale, Math.min(maxScale, view.scale * Math.exp(-Math.max(-maxWheelDelta, Math.min(maxWheelDelta, delta)) * wheelSpeed)));
  const ratio = scale / view.scale;
  return { scale, x: point.x - (point.x - view.x) * ratio, y: point.y - (point.y - view.y) * ratio };
}
export function panImage(view: ImageViewport, x: number, y: number): ImageViewport { return { ...view, x: view.x + x, y: view.y + y }; }
