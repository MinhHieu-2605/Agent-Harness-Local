// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Nút dùng chung cho các màn ===
import { useTranslation } from '../../effects/useTranslation.effect';
import { Icon } from '../ui/Icon';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Không tự giữ hoặc đổi dữ liệu cây ===
interface FolderPanelToggleProps { isOpen: boolean; onToggle: () => void; }

export function FolderPanelToggle({ isOpen, onToggle }: FolderPanelToggleProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Ngôn ngữ giao diện dùng chung ===
  const t = useTranslation();
  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Nhãn đúng trạng thái hiện tại ===
  const label = isOpen ? t("Close folder window") : t("Open folder window");
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Cùng icon panel phải và ID điều khiển ===
  return <button className="ui-icon-button" type="button" onClick={onToggle} aria-label={label} data-tooltip={label} aria-expanded={isOpen} aria-controls="folder-window"><Icon name="panel-right" /></button>;
}
