// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Icon được định danh trong assets ===
import { useTranslation } from '../../effects/useTranslation.effect';
import { Icon } from '../ui/Icon';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Component chỉ nhận trạng thái và callback native ===
interface WindowControlsProps { isMaximized: boolean; onMinimize: () => void; onToggleMaximize: () => void; onClose: () => void; }

export function WindowControls({ isMaximized, onMinimize, onToggleMaximize, onClose }: WindowControlsProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Ngôn ngữ giao diện dùng chung ===
  const t = useTranslation();
  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Icon khôi phục thay cho phóng to khi OS báo maximized ===
  const maximizeLabel = isMaximized ? t("Restore window") : t("Maximize window");
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Ba nút trắng cùng kích thước, không thuộc vùng kéo ===
  return <div className="window-controls" aria-label={t("Window controls")}>
    <button className="ui-icon-button window-control" type="button" onClick={onMinimize} aria-label={t("Minimize window")} data-tooltip={t("Minimize window")}><Icon name="window-minimize" /></button>
    <button className="ui-icon-button window-control" type="button" onClick={onToggleMaximize} aria-label={maximizeLabel} data-tooltip={maximizeLabel}><Icon name={isMaximized ? 'window-restore' : 'window-maximize'} /></button>
    <button className="ui-icon-button window-control window-control--close" type="button" onClick={onClose} aria-label={t("Close window")} data-tooltip={t("Close window")}><Icon name="close" /></button>
  </div>;
}
