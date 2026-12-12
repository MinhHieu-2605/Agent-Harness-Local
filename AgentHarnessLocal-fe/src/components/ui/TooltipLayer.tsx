// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Lớp tooltip dùng chung, hiệu ứng tách riêng ===
import { useId, useRef } from 'react';
import { useTooltip } from '../../effects/useTooltip.effect';

export function TooltipLayer() {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Mỗi cửa sổ có một tooltip riêng ===
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Có cleanup khi cửa sổ đóng ===
  useTooltip(ref, id);
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Popover nằm trên modal, không chiếm layout ===
  return <div ref={ref} id={id} role="tooltip" className="ui-tooltip" popover="manual" />;
}
