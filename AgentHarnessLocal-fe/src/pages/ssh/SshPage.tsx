// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Điều phối màn kết nối SSH ===
import { lazy, Suspense } from 'react';
import type { useSshFiles } from '../../core/hooks/useSshFiles.hook';
import { useOutletContext } from 'react-router-dom';
import type { TerminalController } from '../../config/terminal.config';
import { useTranslation } from '../../effects/useTranslation.effect';
import { ConfirmDiscardDialog } from '../../components/ui/ConfirmDiscardDialog';
import { ActionMenu } from '../../components/ui/ActionMenu';
import { FolderPanelToggle } from '../../components/shared/FolderPanelToggle';
import { SshTerminalTabs } from '../../components/shared/SshTerminalTabs';
import { SshPasswordDialog } from '../../components/shared/SshPasswordDialog';
import { SshDialog } from '../../components/shared/SshDialog';
import { TerminalPanel } from '../../components/shared/TerminalPanel';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Màn SSH dùng trạng thái phiên riêng ===
interface SshPageContext {
  ssh: TerminalController;
  sshFiles: ReturnType<typeof useSshFiles>;
  showSshDialog: boolean;
  closeSshDialog: () => void;
  sshFolderOpen: boolean;
  toggleSshFolder: () => void;
  refreshSshFolder?: () => void;
}

const SshFileWorkspace = lazy(() => import('../../components/shared/SshFileWorkspace').then(module => ({ default: module.SshFileWorkspace })));
const SshFileTabs = lazy(() => import('../../components/shared/SshFileWorkspace').then(module => ({ default: module.SshFileTabs })));

// === [TẦNG 9 - HÀM TIỆN ÍCH THUẦN TÚY]: Không có hàm tiện ích cục bộ ===
export function SshPage() {
  // === [TẦNG 3 - BỐI CẢNH HỆ THỐNG & STORE]: Chỉ lấy danh sách phiên SSH ===
  const { ssh, sshFiles, showSshDialog, closeSshDialog, sshFolderOpen, toggleSshFolder, refreshSshFolder } = useOutletContext<SshPageContext>();

  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Nhãn dùng ngôn ngữ hiện tại ===
  const t = useTranslation();
  const session = ssh.active;
  const server = session?.ssh;
  const prompt = server?.passwordPrompt;


  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Phiên hiện hành do controller quản lý ===
  // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Hook quản lý đồng bộ và dọn theo vòng đời màn ===
  // === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Controller tạo và đóng phiên ===
  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Mở và đóng form ===


  function showTerminal() { sshFiles.select(null); }

  function refreshFolder() {
    refreshSshFolder?.();
  }

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Vùng phiên và hộp thoại SSH ===
  return <section className="ssh-workspace" aria-label="SSH">
    <header className="chat-window-heading ssh-workspace-heading">
      <SshTerminalTabs controller={ssh} terminalVisible={!sshFiles.activeId} onShowTerminal={showTerminal} />
      <div className="chat-heading-toolbar">
        <ActionMenu label={t('SSH workspace actions')} actions={[
          { label: t('Refresh remote folder'), icon: 'refresh', disabled: !sshFolderOpen || !refreshSshFolder, onClick: refreshFolder },
        ]} />
        <FolderPanelToggle isOpen={sshFolderOpen} onToggle={toggleSshFolder} />
      </div>
    </header>
    {sshFiles.files.length > 0 && <Suspense fallback={null}><SshFileTabs {...sshFiles} /></Suspense>}
    <div className="ssh-terminal-viewport" hidden={Boolean(sshFiles.activeId)}>
      <TerminalPanel controller={ssh} standalone ssh />
    </div>
    {(sshFiles.files.length > 0 || sshFiles.error) && <Suspense fallback={<p className="code-view-message">{t('Loading file…')}</p>}>
      <SshFileWorkspace {...sshFiles} />
    </Suspense>}
    {!showSshDialog && !ssh.closeRequest && !sshFiles.discardFile && session && server && prompt != null && <SshPasswordDialog
      key={`${session.id}:${prompt}`} id={session.id} server={server} prompt={prompt}
      respond={ssh.respondSshPassword} />}
    {sshFiles.discardFile && <ConfirmDiscardDialog name={sshFiles.discardFile.name}
      onConfirm={sshFiles.confirmDiscard} onClose={sshFiles.cancelDiscard} />}
    {showSshDialog && <SshDialog onConnect={ssh.connectSsh} onClose={closeSshDialog} />}
  </section>;
}
