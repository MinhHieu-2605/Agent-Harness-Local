// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Component chỉ nhận callbacks IO và hiệu ứng DOM ===
import type { TerminalController,TerminalSession } from '../../config/terminal.config';
import { useTerminalEmulator } from '../../effects/useTerminalEmulator.effect';
import { useTranslation } from '../../effects/useTranslation.effect';
// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Không gọi API từ component ===
interface TerminalSurfaceProps {session:TerminalSession;controller:TerminalController;visible:boolean;}
export function TerminalSurface({session,controller,visible}:TerminalSurfaceProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Renderer được dọn khi đổi tab/mode ===
  const t=useTranslation(),readOnly=controller.mode==='output';
  const ref=useTerminalEmulator({id:session.id,visible,readOnly,trimmedMessage:t('Earlier output was trimmed.'),exitedMessage:t('Process exited'),read:controller.read,write:controller.write,resize:controller.resize,readClipboard:controller.readClipboard,writeClipboard:controller.writeClipboard,onError:controller.reportError});
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Xterm sở hữu nội dung DOM bên trong vùng này ===
  return <div ref={ref} className={`terminal-surface${readOnly?' is-output':''}`} role="region" aria-label={t(readOnly?'Terminal output':'Terminal input')} />;
}
