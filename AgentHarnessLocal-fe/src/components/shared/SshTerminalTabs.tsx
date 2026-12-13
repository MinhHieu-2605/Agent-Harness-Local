// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Dải tab dùng kiểu chung với trình duyệt ===
import type { TerminalController, TerminalSession } from '../../config/terminal.config';
import { useTranslation } from '../../effects/useTranslation.effect';
import { Icon } from '../ui/Icon';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Callback chỉ thao tác trên tab SSH ===
interface SshTerminalTabsProps {
  controller: TerminalController;
  terminalVisible?: boolean;
  onShowTerminal?: () => void;
}

interface SshTerminalTabProps {
  session: TerminalSession;
  label: string;
  active: boolean;
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
}

function SshTerminalTab({ session, label, active, onSelect, onClose }: SshTerminalTabProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Lấy ngôn ngữ giao diện ===
  const t = useTranslation();

  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Chọn hoặc đóng đúng tab ===
  function select() { onSelect(session.id); }
  function close() { onClose(session.id); }

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Tab và nút đóng riêng ===
  return <div className="browser-tab" data-active={active}>
    <button className="browser-tab-select" type="button" role="tab" aria-selected={active} onClick={select}>
      <Icon name="terminal" /><span>{label}</span>
      {session.exitCode !== null && <span className="terminal-exit-dot" aria-label={t('Exited')} />}
    </button>
    <button className="ui-icon-button browser-tab-close" type="button" onClick={close}
      aria-label={`${t('Close terminal')}: ${label}`} data-tooltip={t('Close terminal')}><Icon name="close" /></button>
  </div>;
}

export function SshTerminalTabs({ controller, terminalVisible = true, onShowTerminal }: SshTerminalTabsProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Nhãn tab theo ngôn ngữ hiện tại ===
  const t = useTranslation();

  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Chỉ hiện tab của máy đang chọn ===
  const row = controller.activeSshRow;

  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Mở PTY khác trên cùng máy ===
  function addTab() {
    onShowTerminal?.();
    if (row) void controller.connectSsh(row.profile, true).catch(controller.reportError);
  }

  function selectTab(id: string) {
    onShowTerminal?.();
    controller.select(id);
  }

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Dải tab cuộn ngang và nút cộng ===
  if (!row) return null;
  return <div className="ssh-terminal-tabs">
    <div className="browser-tabs" role="tablist" aria-label={t('Terminal sessions')}>
      {row.tabs.map((session, index) => <SshTerminalTab key={session.id} session={session}
        label={`${t('Terminal')} ${session.ssh?.tabNumber ?? index + 1}`}
        active={terminalVisible && session.id === controller.active?.id} onSelect={selectTab} onClose={controller.requestClose} />)}
    </div>
    <button className="ui-icon-button" type="button" onClick={addTab} disabled={controller.creating}
      aria-label={t('New terminal')} data-tooltip={t('New terminal')}><Icon name="plus" /></button>
  </div>;
}
