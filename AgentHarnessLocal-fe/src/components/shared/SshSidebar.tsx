// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Danh sách máy nhận trạng thái và callback qua props ===
import { useState } from 'react';
import { SSH_NAME_MAX_LENGTH } from '../../config/terminal.config';
import type { SshProfile, SshRow, TerminalController } from '../../config/terminal.config';
import { useTranslation } from '../../effects/useTranslation.effect';
import { ConfirmDeleteDialog } from '../ui/ConfirmDeleteDialog';
import { ActionMenu } from '../ui/ActionMenu';
import { EditValueDialog } from '../ui/EditValueDialog';
import { Icon } from '../ui/Icon';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Chỉ hiển thị các phiên SSH ===
interface SshSidebarProps {
  controller: TerminalController;
  onAdd: () => void;
}

interface SshServerRowProps {
  row: SshRow;
  controller: TerminalController;
  onRename: (profile: SshProfile) => void;
  onDelete: (profile: SshProfile) => void;
}

function SshServerRow({ row: { profile, session, tabs }, controller, onRename, onDelete }: SshServerRowProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Lấy ngôn ngữ giao diện ===
  const t = useTranslation();

  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Hiện trạng thái thực do OpenSSH báo ===
  const server = session?.ssh;
  const title = profile.name || profile.host;
  const activeTabs = tabs.filter(tab => tab.exitCode === null);
  const running = activeTabs.length > 0;
  const status = running ? (activeTabs.some(tab => tab.ssh?.authenticated) ? 'Connected' : 'Connecting')
    : (server?.disconnected || session?.exitCode !== 255 ? 'Disconnected' : 'Connection failed');
  const tone = status === 'Connected' ? 'ui-text-success' : status === 'Connection failed' ? 'ui-text-danger'
    : server?.disconnected ? 'ui-text-warning' : '';
  const selected = controller.activeSshRow?.profile.id === profile.id;

  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Chọn, đổi tên hoặc mở lại phiên ===
  function select() { if (session) controller.select(session.id); else reconnect(); }
  function rename() { onRename(profile); }
  function requestDelete() { onDelete(profile); }
  function disconnect() { if (session) controller.disconnectSsh(session.id); }
  function reconnect() {
    void controller.connectSsh(profile).catch(controller.reportError);
  }

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Tên, địa chỉ và trạng thái của máy ===
  return <li className="ssh-server-row" data-active={selected}>
    <button className="ssh-server-select" type="button" onClick={select} aria-pressed={selected} data-tooltip={!session ? t("Reconnect SSH") : undefined}>
      <span className="ssh-server-name">{title}</span>
      <span className="ssh-server-address">{profile.username}@{profile.host}</span>
      <span className={`ssh-server-status ${tone}`} data-status={status}>{t(status)}</span>
    </button>
    <ActionMenu label={t('SSH server actions')} actions={[
      { label: t('Rename'), icon: 'edit', onClick: rename },
      running ? { label: t('Disconnect SSH'), icon: 'stop', warning: true, onClick: disconnect }
        : { label: t('Reconnect SSH'), icon: 'play', onClick: reconnect },
      { label: t('Delete SSH connection'), icon: 'trash', danger: true, onClick: requestDelete },
    ]} />
  </li>;
}

export function SshSidebar({ controller, onAdd }: SshSidebarProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Theo dõi máy đang đổi tên ===
  const t = useTranslation();
  const [deleteTarget, setDeleteTarget] = useState<SshProfile | null>(null);
  const [renameTarget, setRenameTarget] = useState<SshProfile | null>(null);

  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Gửi tên mới cho controller ===
  function cancelDelete() { setDeleteTarget(null); }
  function confirmDelete() {
    if (deleteTarget) controller.deleteSsh(deleteTarget.id);
    cancelDelete();
  }
  function cancelRename() { setRenameTarget(null); }
  function rename(name: string) {
    if (renameTarget) controller.renameSsh(renameTarget.id, name);
    cancelRename();
  }

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Khung máy chủ nằm trong sidebar chung ===
  return <section className="ssh-sidebar" aria-label={t('SSH servers')}>
    <header className="ssh-sidebar-heading">
      <h2>{t('SSH servers')}</h2>
      <button className="ui-icon-button" type="button" onClick={onAdd} disabled={!controller.available}
        aria-label={t('Add SSH server')} data-tooltip={t('Add SSH server')}><Icon name="plus" /></button>
    </header>
    <ul className="ssh-server-list">
      {controller.sshRows.map(row => <SshServerRow key={row.profile.id} row={row}
        controller={controller} onRename={setRenameTarget} onDelete={setDeleteTarget} />)}
    </ul>
    {deleteTarget && <ConfirmDeleteDialog name={deleteTarget.name || deleteTarget.host}
      title="Delete SSH connection?" confirmLabel="Delete SSH connection"
      description="This removes the saved server and ends any active SSH session."
      onConfirm={confirmDelete} onClose={cancelDelete} />}
    {renameTarget && <EditValueDialog title="Rename SSH server" label="Display name" initialValue={renameTarget.name || renameTarget.host}
      maxLength={SSH_NAME_MAX_LENGTH} onConfirm={rename} onClose={cancelRename} />}
  </section>;
}
