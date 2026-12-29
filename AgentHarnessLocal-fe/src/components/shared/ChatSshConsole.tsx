import type { TerminalController, TerminalSession } from '../../config/terminal.config';
import { useModalDialog } from '../../effects/useModalDialog.effect';
import { useTranslation } from '../../effects/useTranslation.effect';
import { Icon } from '../ui/Icon';
import { TerminalSurface } from './TerminalSurface';

export function ChatSshConsole({ controller, session, onClose }: {
  controller: TerminalController;
  session: TerminalSession;
  onClose: () => void;
}) {
  const dialog = useModalDialog();
  const t = useTranslation();
  return <dialog ref={dialog} className="ui-dialog chat-ssh-console" aria-label={t('SSH terminal')}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <header className="ui-dialog-heading">
      <h2>{t('SSH terminal')} · {session.title}</h2>
      <button type="button" className="ui-icon-button" aria-label={t('Close dialog')} onClick={onClose}><Icon name="close" /></button>
    </header>
    <TerminalSurface key={session.id} controller={controller} session={session} visible />
  </dialog>;
}
