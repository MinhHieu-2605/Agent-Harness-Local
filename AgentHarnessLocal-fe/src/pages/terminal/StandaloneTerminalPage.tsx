// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Cửa sổ shell độc lập, không tải chat hoặc cây tệp ===
import { useTerminal } from '../../core/hooks/useTerminal.hook';
import { TerminalPanel } from '../../components/shared/TerminalPanel';
import { WindowControls } from '../../components/shared/WindowControls';
import { TooltipLayer } from '../../components/ui/TooltipLayer';
import { Icon } from '../../components/ui/Icon';
import { useTranslation } from '../../effects/useTranslation.effect';
export function StandaloneTerminalPage() {
  // === [TẦNG 3 - BỐI CẢNH HỆ THỐNG & STORE]: Nhận các phiên PTY đang chạy từ Rust ===
  const terminal=useTerminal(undefined,true);
  const t=useTranslation();
  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Đóng cửa sổ trả shell về ứng dụng ===
  function minimize(){terminal.windowAction('minimize');}
  function maximize(){terminal.windowAction('maximize');}
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Khung bo góc nhận cùng Appearance và ngôn ngữ ===
  return <div className="standalone-terminal-root"><header className="terminal-window-heading"><Icon name="terminal" /><span>{t('Terminal')} — Apex Local</span><WindowControls isMaximized={terminal.state.maximized} onMinimize={minimize} onToggleMaximize={maximize} onClose={terminal.dock} /></header><TerminalPanel controller={terminal} standalone /><div className="terminal-native-resize-handle" aria-hidden="true" /><TooltipLayer /></div>;
}
