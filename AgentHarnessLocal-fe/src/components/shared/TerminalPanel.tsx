// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Panel nhận controller, dùng shared menu/dialog/theme ===
import type { TerminalController } from '../../config/terminal.config';
import { useMotionPresence } from '../../effects/useMotionPresence.effect';
import { useTerminalPanelResize } from '../../effects/useTerminalPanelResize.effect';
import { useTranslation } from '../../effects/useTranslation.effect';
import { useModalDialog } from '../../effects/useModalDialog.effect';
import { TerminalShellMenu } from './TerminalShellMenu';
import { TerminalSurface } from './TerminalSurface';
import { Icon } from '../ui/Icon';
// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Ẩn chỉ tác động layout, không đóng shell ===
interface TerminalPanelProps {controller:TerminalController;standalone?:boolean;ssh?:boolean;}
function CloseTerminalDialog({controller}:{controller:TerminalController}) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Xác nhận có thể hủy bằng Escape ===
  const t=useTranslation(),ref=useModalDialog();
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Chỉ đóng PTY sau khi người dùng xác nhận ===
  return <dialog ref={ref} className="ui-dialog" aria-label={t('Close terminal')} onCancel={event=>{event.preventDefault();controller.cancelClose();}}><header className="ui-dialog-heading"><h2>{t('Close terminal')}</h2><button className="ui-icon-button" type="button" onClick={controller.cancelClose} aria-label={t('Close dialog')}><Icon name="close" /></button></header><div className="ui-dialog-body"><p>{controller.closeRequest?.title}</p><p>{t('Running processes in this terminal will be stopped.')}</p></div><footer className="ui-dialog-actions"><button className="ui-button" type="button" onClick={controller.cancelClose}>{t('Cancel')}</button><button className="ui-button ui-button-danger" type="button" onClick={controller.confirmClose}>{t('Close terminal')}</button></footer></dialog>;
}
export function TerminalPanel({controller,standalone=false,ssh=false}:TerminalPanelProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Resize effect dùng cùng token trên mọi màn ===
  const t=useTranslation(),visible=standalone||controller.open&&!controller.state.detached;
  const {panelRef,handleRef}=useTerminalPanelResize(visible&&!standalone,controller.maximized);
  const presence=useMotionPresence(visible,'bottom',panelRef);
  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Quyền điều khiển chuyển sang cửa sổ đang sở hữu PTY ===
  const unavailable=!controller.available||controller.creating||!standalone&&controller.state.detached;
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Hai chế độ dùng cùng dữ liệu output thật ===
  return <section ref={panelRef} id={ssh?'ssh-panel':standalone?'standalone-terminal-panel':'terminal-panel'} className={`terminal-panel${standalone?' is-standalone':''}${controller.maximized?' is-maximized':''}`} data-motion-open={visible} hidden={!presence.visible} inert={!visible} aria-label={ssh ? controller.active?.title ?? 'SSH' : t('Terminal')}>
    {!standalone&&!controller.maximized&&<div ref={handleRef} className="terminal-panel-resizer" role="separator" tabIndex={0} aria-orientation="horizontal" aria-controls="terminal-panel" aria-label={t('Resize terminal')} />}
    {!ssh && <header className="terminal-heading">
      <div className="terminal-modes" role="tablist" aria-label={t('Terminal view')}>{(['terminal','output'] as const).map(mode=><button key={mode} className="terminal-mode-button" type="button" role="tab" data-mode={mode} aria-selected={controller.mode===mode} onClick={()=>controller.setMode(mode)}>{t(mode==='terminal'?'Terminal':'Output')}</button>)}</div>
      <div className="terminal-session-tabs" role="tablist" aria-label={t('Terminal sessions')}>{controller.state.sessions.map(session=><div className="terminal-session-tab" key={session.id} data-active={controller.active?.id===session.id}><button type="button" role="tab" aria-selected={controller.active?.id===session.id} onClick={()=>controller.select(session.id)} data-tooltip={session.cwd}><Icon name="terminal" /><span>{session.title}</span>{session.exitCode!==null&&<span className="terminal-exit-dot" aria-label={t('Exited')} />}</button><button className="ui-icon-button" type="button" onClick={()=>controller.requestClose(session.id)} aria-label={`${t('Close terminal')}: ${session.title}`} data-tooltip={t('Close terminal')}><Icon name="close" /></button></div>)}</div>
      <div className="terminal-actions"><button className="ui-icon-button terminal-new" type="button" disabled={unavailable} onClick={()=>controller.create()} aria-label={t('New terminal')} data-tooltip={t('New terminal')}><Icon name="plus" /></button><TerminalShellMenu shells={controller.state.shells} disabled={unavailable} onCreate={controller.create} onRefresh={controller.refreshShells} />
        <button className="ui-icon-button terminal-window-action" type="button" disabled={!controller.available} onClick={standalone?controller.dock:controller.detach} aria-label={t(standalone?'Return to app':'Open in separate window')} data-tooltip={t(standalone?'Return to app':'Open in separate window')}><Icon name={standalone?'window-restore':'open-window'} /></button>
        {!standalone&&<><button className="ui-icon-button terminal-maximize" type="button" onClick={controller.maximize} aria-label={t(controller.maximized?'Restore terminal panel':'Maximize terminal panel')} data-tooltip={t(controller.maximized?'Restore terminal panel':'Maximize terminal panel')}><Icon name={controller.maximized?'window-restore':'window-maximize'} /></button><button className="ui-icon-button terminal-hide" type="button" onClick={controller.hide} aria-label={t('Hide terminal')} data-tooltip={t('Hide terminal')}><Icon name="window-minimize" /></button></>}
      </div>
    </header>}
    {controller.active&&!ssh&&<div className="terminal-context"><Icon name="folder" /><span data-tooltip={controller.active.cwd}>{controller.active.cwd}</span>{controller.active.exitCode!==null&&<span>{t('Exited')} · {controller.active.exitCode}</span>}</div>}
    {controller.error&&<p className="terminal-error" role="alert">{t(controller.error)}</p>}
    {controller.active?<TerminalSurface key={`${controller.active.id}:${controller.mode}`} session={controller.active} controller={controller} visible={visible} />:<div className="terminal-empty"><Icon name="terminal" /><p>{t(ssh ? (controller.available ? 'Connect to a server over SSH.' : 'Open the Linux app to use SSH.') : (controller.available ? 'Open a terminal to run commands in this project.' : 'Open the Linux app to use Terminal.'))}</p>{controller.available&&!ssh&&<button className="ui-button" type="button" disabled={controller.creating} onClick={()=>controller.create()}>{t('New terminal')}</button>}</div>}
    {controller.closeRequest&&<CloseTerminalDialog controller={controller} />}
  </section>;
}
