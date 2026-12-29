import { useState } from 'react';
import type { SshConnection, SshProfile } from '../../config/terminal.config';
import { useSshBackgroundProfiles } from '../../core/hooks/useSshBackgroundProfiles.hook';
import { sshServerKey, type sshConnectionStatus } from '../../core/utils/terminal.util';
import { useTranslation } from '../../effects/useTranslation.effect';
import { ActionMenu, type MenuAction } from '../ui/ActionMenu';

interface ChatMachineMenuProps {
  connection: SshConnection | null;
  onSelectLocal: () => void;
  onOpenServer: (profile: SshProfile) => void;
  onAddServer: () => void;
  onOpenConsole?: () => void;
}

export function ChatMachineMenu({ connection, onSelectLocal, onOpenServer, onAddServer, onOpenConsole }: ChatMachineMenuProps) {
  const t = useTranslation();
  const [open, setOpen] = useState(false);
  const { profiles, error: profilesError } = useSshBackgroundProfiles(open);
  const local = t('This computer');
  const selectedKey = connection && sshServerKey(connection);
  const servers: MenuAction[] = profiles.map(profile => ({
    id: profile.id,
    label: profile.name || profile.host,
    icon: 'server-stack',
    selected: sshServerKey(profile) === selectedKey,
    onClick: () => onOpenServer(profile),
  }));

  return <div className="chat-machine-control">
    <ActionMenu label={t('Choose computer')} text={connection ? connection.name || connection.host : local}
      icon={connection ? 'server-stack' : 'device-storage'}
      className="chat-machine-trigger" menuClassName="chat-machine-menu" onOpenChange={setOpen}
      actions={[
        { id: 'local', label: local, icon: 'device-storage', selected: !connection, onClick: onSelectLocal },
        ...servers,
        ...(profilesError ? [{ id: 'error', label: t('Could not load SSH servers.'), icon: 'warning' as const, disabled: true }] : []),
        ...(onOpenConsole ? [{ id: 'console', label: t('Open SSH terminal'), icon: 'terminal' as const, onClick: onOpenConsole }] : []),
        { id: 'add', label: t('Add SSH connection'), icon: 'plus', onClick: onAddServer },
      ]} />
  </div>;
}

export function ChatMachineStatus({ status, error }: { status: ReturnType<typeof sshConnectionStatus>; error: string | null }) {
  const t = useTranslation();
  const statusLabel = t(status === 'Disconnected' ? 'Not connected' : status);
  return <span role="status" className="chat-machine-status" data-status={status} data-tooltip={error || statusLabel}>
    <i aria-hidden="true" />{statusLabel}
  </span>;
}
