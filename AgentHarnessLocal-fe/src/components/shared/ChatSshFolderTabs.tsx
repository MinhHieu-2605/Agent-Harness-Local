import type { SshConnection } from '../../config/terminal.config';
import { sshServerKey, type sshConnectionStatus } from '../../core/utils/terminal.util';
import { useTranslation } from '../../effects/useTranslation.effect';
import { Icon } from '../ui/Icon';

interface Props {
  servers: { connection: SshConnection; status: ReturnType<typeof sshConnectionStatus> }[];
  selectedKey: string | null;
  onSelect: (key: string) => void;
  onAdd: () => void;
}

export function ChatSshFolderTabs({ servers, selectedKey, onSelect, onAdd }: Props) {
  const t = useTranslation();
  const add = t('Add SSH connection');
  return <div className="ssh-folder-navigation">
    <div className="ssh-folder-servers" role="group" aria-label={t('SSH servers')}>
      {servers.map(({ connection, status }) => {
        const key = sshServerKey(connection);
        const name = connection.name || connection.host;
        const label = `${name} · ${t(status === 'Disconnected' ? 'Not connected' : status)}`;
        return <button key={key} type="button" className="ssh-folder-server" aria-pressed={key === selectedKey}
          aria-label={label} data-tooltip={label} data-status={status} onClick={() => onSelect(key)}>
          <i aria-hidden="true" /><span>{name}</span>
        </button>;
      })}
    </div>
    <button className="ui-icon-button" type="button" aria-label={add} data-tooltip={add} onClick={onAdd}>
      <Icon name="plus" />
    </button>
  </div>;
}
