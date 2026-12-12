// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Component chỉ cung cấp điểm kéo, DOM do effects quản lý ===
import { useTranslation } from '../../effects/useTranslation.effect';
import type { RefObject } from 'react';
import type { ResizablePanel } from '../../config/panels.config';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Dữ liệu accessibility nhận từ layout ===
interface PanelResizeHandleProps { handleRef: RefObject<HTMLDivElement | null>; side: ResizablePanel; controls: string; }

export function PanelResizeHandle({ handleRef, side, controls }: PanelResizeHandleProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Ngôn ngữ giao diện dùng chung ===
  const t = useTranslation();
  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Nhãn tiếng Anh dùng chung với app ===
  const label = side === 'chat' ? t("Resize chat panel") : t("Resize folder panel");
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Effect cập nhật aria-valuenow theo chiều rộng thực ===
  return <div ref={handleRef} className={`panel-resize-handle panel-resize-handle--${side}`} role="separator" tabIndex={0} aria-label={label} aria-orientation="vertical" aria-controls={controls} data-tooltip={t("Drag to resize. Use arrow keys to adjust, Home to collapse, Enter to reset.")} />;
}
