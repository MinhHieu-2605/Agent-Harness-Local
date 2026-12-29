import type { SshConnection } from '../config/terminal.config';
import {COLAB_RECONNECT_ROUTE,MODELS_SETTINGS_ROUTE} from '../config/settings.config';
import {useModelSettingsNavigation} from '../effects/useModelSettingsNavigation.effect';
// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: State giao diện, router và thành phần điều hướng ===
import { useMotionPresence,useMotionChange } from '../effects/useMotionPresence.effect';
import { useTranslation } from '../effects/useTranslation.effect';
import { lazy, Suspense, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import {useChatDeletionUndo} from '../core/hooks/useChatDeletionUndo.hook';
import type { ChatChangeSelection } from '../config/agentActivity.config';
import type { ChatAttachmentKind, ChatPageContext } from '../config/chat.config';
import type { CodeFileSource, DirectorySelection, FolderClipboardEntry, FolderClipboardMode, WorkspaceEntryOperation } from '../config/folder.config';
import { hasCodeChanges } from '../core/utils/fileViewer.util';
import { COLAB_ROUTE, NAVIGATION_ITEMS, SSH_ROUTE } from '../config/navigation.config';
import type { SettingsSectionId } from '../config/settings.config';
import { getSettingsSection } from '../core/utils/settings.util';
import { LibrarySidebar } from '../components/shared/LibrarySidebar';
import { SettingsSidebar } from '../components/shared/SettingsSidebar';
import { useBrowserPreview } from '../core/hooks/useBrowserPreview.hook';
import { useSshFiles } from '../core/hooks/useSshFiles.hook';
import { useSshFolder } from '../core/hooks/useSshFolder.hook';
import { useTerminal } from '../core/hooks/useTerminal.hook';
import { SshSidebar } from '../components/shared/SshSidebar';
import { TerminalPanel } from '../components/shared/TerminalPanel';
import { BrowserWindow } from '../components/shared/BrowserWindow';
import type {MemoryKind} from '../core/utils/memoryWindow.util';
import {useMemoryWindow} from '../core/hooks/useMemoryWindow.hook';
import { useCodeWindow } from '../core/hooks/useCodeWindow.hook';
import type { CodeWindowAction } from '../config/codeWindow.config';
import { useFileViewer } from '../core/hooks/useFileViewer.hook';
import { WorkspaceViewTabs } from '../components/shared/WorkspaceViewTabs';
import { useProjectWorkspace } from '../core/hooks/useProjectWorkspace.hook';
import { useUnsavedCodeGuard } from '../effects/useUnsavedCodeGuard.effect';
import { useResizablePanels } from '../effects/useResizablePanels.effect';
import { PanelResizeHandle } from '../components/ui/PanelResizeHandle';
import { useDesktopWindowControls } from '../effects/useDesktopWindowControls.effect';
import { WindowControls } from '../components/shared/WindowControls';
import { MemoryWindow, MemoryWindowToggle } from '../components/shared/MemoryWindow';
import { FolderPanelToggle } from '../components/shared/FolderPanelToggle';
import { useProjectSourcePreview } from '../core/hooks/useProjectSourcePreview.hook';
import { useDetachedChatWindow } from '../effects/useDetachedChatWindow.effect';
import { ChatActions } from '../components/shared/ChatActions';
import { ChatMachineMenu, ChatMachineStatus } from '../components/shared/ChatMachineMenu';
import { ChatSshConsole } from '../components/shared/ChatSshConsole';
import { ChatSshFolderTabs } from '../components/shared/ChatSshFolderTabs';
import { SshDialog } from '../components/shared/SshDialog';
import { SshPasswordDialog } from '../components/shared/SshPasswordDialog';
import { sshConnectionStatus, sshServerKey } from '../core/utils/terminal.util';
import { ChatProjectMenu } from '../components/shared/ChatProjectMenu';
import { DetachedChatWindow } from '../components/shared/DetachedChatWindow';
import { ChatSidebar } from '../components/shared/ChatSidebar';
import { ChatAttachmentMenu } from '../components/shared/ChatAttachmentMenu';
import { FolderWindow } from '../components/shared/FolderWindow';
import { MainNavigation } from '../components/shared/MainNavigation';
import { ProjectDialog } from '../components/shared/ProjectDialog';
import { TooltipLayer } from '../components/ui/TooltipLayer';
import { Icon } from '../components/ui/Icon';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: ID vùng panel cho thuộc tính aria-controls ===
interface ChatSshConnection { connection: SshConnection; opening: boolean; error: string | null; }
interface ChatSshServer { key: string; connection: SshConnection; status: ReturnType<typeof sshConnectionStatus>; }

interface ProjectRequest { directory: DirectorySelection | null; fromComposer?: boolean; }
const CodeWindow = lazy(() => import('../components/shared/CodeWindow').then((module) => ({ default: module.CodeWindow })));
const ChatChangesPanel = lazy(() => import('../components/shared/ChatChangesPanel').then(module => ({default: module.ChatChangesPanel})));
const PANEL_IDS = { home: 'chat-sidebar', screen: 'screen-sidebar' } as const;

export function MainLayout() {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Ngôn ngữ giao diện dùng chung ===
  const t = useTranslation();
  // === [TẦNG 3 - BỐI CẢNH HỆ THỐNG & STORE]: Đọc màn đang chọn từ URL ===
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  useModelSettingsNavigation(navigate);

  // Hook giữ phiên/thư mục trong layout; đóng panel không tháo state của useChatSessions.
  const projects = useProjectWorkspace();
  const { chat, workspace } = projects;
  const fileViewer = useFileViewer(workspace.activeProjectId);
  const detachedCode = useCodeWindow(fileViewer, handleDetachedCodeAction, handleDockCode);
  const terminal=useTerminal(workspace.activeProjectId);
  const isSshPage = pathname === SSH_ROUTE;
  const isColabPage = pathname === COLAB_ROUTE;
  const [chatSshKey, setChatSshKey] = useState<string | null>(null);
  const [chatSshConnections, setChatSshConnections] = useState<ReadonlyMap<string, ChatSshConnection>>(() => new Map());
  const [showChatSshDialog, setShowChatSshDialog] = useState(false);
  const [showChatSshConsole, setShowChatSshConsole] = useState(false);
  const ssh = useTerminal(null, false, true, isSshPage || pathname === '/' && chatSshConnections.size > 0);
  const sshRowsByKey = new Map(ssh.sshRows.map(row => [sshServerKey(row.profile), row]));
  const chatSsh = chatSshKey === null ? undefined : chatSshConnections.get(chatSshKey);
  const chatSshRow = chatSshKey === null ? undefined : sshRowsByKey.get(chatSshKey);
  const chatSshSession = chatSshRow?.session;
  const chatSshServer = chatSshSession?.ssh;
  const chatSshPrompt = chatSshSession?.exitCode === null ? chatSshServer?.passwordPrompt : null;
  const chatSshServers = [...chatSshConnections].map(([key, entry]): ChatSshServer => {
    const row = sshRowsByKey.get(key);
    const observed = sshConnectionStatus(row);
    const status: ReturnType<typeof sshConnectionStatus> = entry.opening ? 'Connecting'
      : observed === 'Disconnected' && entry.error ? 'Connection failed' : observed;
    return { key, connection: row?.profile ?? entry.connection, status };
  });
  const chatSshStatus = chatSshServers.find(server => server.key === chatSshKey)?.status ?? 'Disconnected';
  const terminalFull=!isSshPage&&!isColabPage&&terminal.open&&terminal.maximized&&!terminal.state.detached;
  const browser=useBrowserPreview(pathname==='/' && fileViewer.view==='browser'&&!terminalFull,false,handleShowBrowser);

  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Mỗi màn giữ trạng thái panel độc lập ===
  const detachedChat = useDetachedChatWindow();
  const windowControls = useDesktopWindowControls('main');
  const [panelOpenByPath, setPanelOpenByPath] = useState<Record<string, boolean>>({});
  const [showSshDialog, setShowSshDialog] = useState(false);
  const [browserMounted,setBrowserMounted]=useState(false);
  const [changes, setChanges] = useState<{ sessionId: string; selection: ChatChangeSelection } | null>(null);
  const [openMemory, setOpenMemory] = useState<MemoryKind | null>('execution');
  const [isFolderOpen, setIsFolderOpen] = useState(false);
  const [isSshFolderOpen, setIsSshFolderOpen] = useState(false);
  const [isChatSshFolderOpen, setIsChatSshFolderOpen] = useState(false);
  const [chatSshPreviewPath, setChatSshPreviewPath] = useState<string | null>(null);
  const chatUsesSshFolder = pathname === '/' && fileViewer.view === 'chat' && chatSsh !== undefined;
  const usesSshFolder = isSshPage || chatUsesSshFolder;
  const sshFolderRequested = isSshPage ? isSshFolderOpen : chatUsesSshFolder && isChatSshFolderOpen;
  const remoteFolderRow = isSshPage ? ssh.activeSshRow : chatUsesSshFolder ? chatSshRow : undefined;
  const sshFolderId = remoteFolderRow?.tabs.find(tab => tab.ssh?.authenticated && tab.exitCode === null)?.id ?? null;
  const sshHomeLabel = t('Remote home');
  const liveSshFolderIds = ssh.state.sessions.filter(tab => tab.ssh?.authenticated && tab.exitCode === null)
    .map(tab => tab.id);
  const [sharingBrowserPage, setSharingBrowserPage] = useState(false);
  const [browserShareError, setBrowserShareError] = useState<string | null>(null);
  const [folderError, setFolderError] = useState<string | null>(null);
  const [projectRequest, setProjectRequest] = useState<ProjectRequest | null>(null);

  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Phiên chat thuộc Trang chủ; Settings có danh mục riêng ===
  const isHomePage = pathname === NAVIGATION_ITEMS[0].path;
  const isLibraryPage = pathname === NAVIGATION_ITEMS[1].path;
  const libraryGroup = new URLSearchParams(search).get('group') ?? 'all';
  const isSettingsPage = pathname === '/settings';
  const visibleChanges = changes && isHomePage && !terminalFull && fileViewer.view === 'chat'
    && changes.sessionId === chat.activeSessionId ? changes.selection : null;
  const memoryRequested = openMemory !== null && isHomePage && !terminalFull && fileViewer.view === 'chat' && !visibleChanges;
  const activeChat = chat.sessionContext(chat.activeSessionId, workspace.activeProjectId,
    chatUsesSshFolder ? sshFolderId : undefined);
  const memory = useMemoryWindow(memoryRequested, openMemory ?? 'execution', activeChat.session, activeChat.partial);
  const visibleMemory = memoryRequested && !memory.expanded;
  const visibleFolder = !visibleMemory && !visibleChanges && !isSettingsPage && !isColabPage && !isLibraryPage
    && (usesSshFolder ? sshFolderRequested : isFolderOpen);
  const sshFolder = useSshFolder(sshFolderId, visibleFolder && usesSshFolder, sshHomeLabel, liveSshFolderIds);
  const sshFiles = useSshFiles(remoteFolderRow?.profile.id ?? null, sshFolderId);
  const chatSshPreview = chatUsesSshFolder && sshFolderId
    ? sshFiles.files.find(file => file.path === chatSshPreviewPath) : undefined;
  const settingsSection = getSettingsSection(new URLSearchParams(search).get('section'));
  const isCodeView = isHomePage && fileViewer.view === 'code';
  const isBrowserView=isHomePage && fileViewer.view==='browser';
  const currentPage = NAVIGATION_ITEMS.find((item) => item.path === pathname) ?? NAVIGATION_ITEMS[0];
  const isPanelOpen = !isColabPage && (panelOpenByPath[pathname] ?? (isHomePage || isSettingsPage || isSshPage || isLibraryPage));
  const panelId = isHomePage ? PANEL_IDS.home : PANEL_IDS.screen;
  const panelLabel = isSshPage ? t('SSH servers') : isHomePage ? 'chat list' : isLibraryPage ? 'library panel' : `${currentPage.label} panel`;
  const toggleLabel = `${isPanelOpen ? 'Close' : 'Open'} ${panelLabel}`;
  const panelPresence=useMotionPresence<HTMLElement>(isPanelOpen,'left');
  const pageMotion=useMotionChange(`${pathname}${search}:${fileViewer.view}:${fileViewer.view==='code'?fileViewer.activeId:chat.activeSessionId}`);
  const detachedContext = chat.sessionContext(detachedChat.target?.sessionId ?? null);
  const chatUndo = useChatDeletionUndo(activeChat);
  const detachedUndo = useChatDeletionUndo(detachedContext);
  const detachedSource = useProjectSourcePreview(detachedContext.session?.id);
  const chatContext: ChatPageContext = {...activeChat, undo:chatUndo, onManageModels:()=>navigate(MODELS_SETTINGS_ROUTE), onReconnectModel:()=>navigate(COLAB_RECONNECT_ROUTE), onOpenProjectSource: handleOpenProjectSource, onReviewChanges: handleReviewChanges};
  const activeProject = chat.folders.find((project) => project.id === workspace.activeProjectId);

  // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Kéo panel chỉ cập nhật chiều rộng DOM ===
  useUnsavedCodeGuard(fileViewer.hasUnsavedChanges || sshFiles.hasUnsavedChanges);
  const folderPanelKey = usesSshFolder ? 'ssh' : `local:${workspace.activeProjectId ?? ''}`;
  const resize = useResizablePanels({
    rightPanel: visibleMemory ? openMemory ?? 'execution' : 'folder',
    chatOpen: isPanelOpen,
    folderOpen: visibleFolder || visibleMemory,
    folderPanelKey: visibleMemory ? 'memory' : folderPanelKey,
    onCloseChat: handleClosePanel,
    onCloseFolder: handleCloseVisibleFolder,
  });

  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Đóng mở bằng cùng một nút ===
  function handleSettingsSection(id: SettingsSectionId) { navigate(`/settings?section=${id}`); }
  function handleOpenFile(source: CodeFileSource) {
    if (!source.projectId) workspace.selectPath(null);
    fileViewer.openFile(source, !detachedCode.detached);
    if (!detachedCode.detached) navigate('/');
  }
  function handleOpenProjectSource(projectId: string, citation: Parameters<typeof fileViewer.openProjectSource>[1]) {
    workspace.selectPath(null);
    fileViewer.openProjectSource(projectId, citation, !detachedCode.detached);
    if (!detachedCode.detached) navigate('/');
  }
  function handleSelectFile(path: string) {
    workspace.selectPath(path);
    const source = workspace.getFileSource(path);
    if (source) handleOpenFile(source);
  }
  function handleEditTreeFile(path: string) {
    fileViewer.setFolderMode('edit', workspace.activeProjectId ?? undefined);
    handleSelectFile(path);
  }
  function workspaceFilesAt(paths: string[], projectId = workspace.activeProjectId) {
    const affected = fileViewer.files.filter(file => {
      const location = fileViewer.getFileLocation(file.id);
      return location && location.projectId === projectId
        && paths.some(path => location.path === path || location.path.startsWith(`${path}/`));
    });
    if (affected.some(file => file.saving || hasCodeChanges(file))) {
      throw new Error('Save or discard changes before renaming or deleting this item.');
    }
    return affected;
  }
  async function handlePasteTreeEntry(mode: FolderClipboardMode, source: FolderClipboardEntry, destination: string, keepBoth: boolean) {
    const parent = source.node.path.slice(0, source.node.path.lastIndexOf('/'));
    const moving = mode === 'cut' && (source.projectId !== workspace.activeProjectId || parent !== destination);
    const affected = moving ? workspaceFilesAt([source.node.path], source.projectId) : [];
    const result = await workspace.pasteEntry(mode, source, destination, keepBoth);
    if (result.status === 'done') for (const file of affected) fileViewer.closeFileIfClean(file.id);
    return result;
  }
  async function handleWorkspaceMutation(path: string, entry: WorkspaceEntryOperation) {
    const changesPath = entry.operation === 'rename' || entry.operation === 'trash';
    const affected = changesPath ? workspaceFilesAt([path]) : [];
    const nextPath = await workspace.mutateEntry(path, entry);
    for (const file of affected) fileViewer.closeFileIfClean(file.id);
    if (changesPath && workspace.selectedPath &&
      (workspace.selectedPath === path || workspace.selectedPath.startsWith(`${path}/`))) workspace.selectPath(null);
    if (nextPath && entry.operation === 'create-file') handleEditTreeFile(nextPath);
    if (nextPath && entry.operation === 'rename' && !entry.directory && affected.length) handleSelectFile(nextPath);
  }
  function handleSelectCodeFile(id: string) {
    const location = fileViewer.getFileLocation(id);
    if (location?.projectId && workspace.openProject(location.projectId)) workspace.selectPath(location.path);
    else workspace.selectPath(null);
    fileViewer.selectFile(id, !detachedCode.detached);
  }
  function handleCloseCodeFile(id: string) {
    const index = fileViewer.files.findIndex((file) => file.id === id);
    if (index < 0) return;
    const nextId = fileViewer.activeId === id ? fileViewer.files[index + 1]?.id ?? fileViewer.files[index - 1]?.id : fileViewer.activeId;
    fileViewer.closeFile(id);
    if (nextId) handleSelectCodeFile(nextId); else workspace.selectPath(null);
  }
  function handleDetachedCodeAction(action: Exclude<CodeWindowAction, { kind: 'dock' }>) {
    if (action.kind === 'mode') { fileViewer.setFolderMode(action.mode); return; }
    if (!fileViewer.files.some(file => file.id === action.id)) return;
    switch (action.kind) {
      case 'select': handleSelectCodeFile(action.id); break;
      case 'close': handleCloseCodeFile(action.id); break;
      case 'reload': fileViewer.reloadFile(action.id); break;
      case 'edit': fileViewer.editFile(action.id, action.draft); break;
      case 'save': void fileViewer.saveFile(action.id); break;
    }
  }

  function handleDockCode() {
    fileViewer.showCode();
    navigate('/');
  }

  function openSshDialog() { setShowSshDialog(true); }
  function closeSshDialog() { setShowSshDialog(false); }
  function handleShowSsh() { navigate(SSH_ROUTE); }
  function handleSelectLocalMachine() {
    setChatSshKey(null);
    setShowChatSshConsole(false);
    setChatSshPreviewPath(null);
  }

  function selectChatSshServer(key: string) {
    setChatSshKey(key);
    setShowChatSshConsole(false);
    setChatSshPreviewPath(null);
    setOpenMemory(null);
    setChanges(null);
    setIsChatSshFolderOpen(true);
  }

  async function connectSshFromChat(connection: SshConnection) {
    const key = sshServerKey(connection);
    selectChatSshServer(key);
    const existing = chatSshConnections.get(key);
    const status = sshConnectionStatus(sshRowsByKey.get(key));
    if (existing && (existing.opening || status === 'Connecting' || status === 'Connected')) return;
    const attempt: ChatSshConnection = { connection, opening: true, error: null };
    setChatSshConnections(current => new Map(current).set(key, attempt));
    function finish(error: string | null) {
      setChatSshConnections(current => current.get(key) === attempt
        ? new Map(current).set(key, { ...attempt, opening: false, error }) : current);
    }
    try {
      await ssh.connectSsh(connection, false, true);
      finish(null);
    } catch (error) {
      finish(String(error));
      throw error;
    }
  }
  function handleToggleTerminal() {
    if (isSshPage || isColabPage) {
      navigate('/');
      if (!terminal.open || terminal.state.detached) terminal.toggle();
      return;
    }
    terminal.toggle();
  }
  function handleShowBrowser() {setBrowserMounted(true);fileViewer.showBrowser();navigate('/');}
  function handleShowChat() { fileViewer.showChat(); navigate('/'); }
  function handleShowCode() { if (fileViewer.activeId) handleSelectCodeFile(fileViewer.activeId); fileViewer.showCode(); navigate('/'); }
  function handleSelectChat(id: string) { if (id !== chat.activeSessionId) setChanges(null); chat.selectSession(id); handleShowChat(); }
  function handleCreateChat(folderId: string | null = null) { setChanges(null); chat.createSession(folderId); handleShowChat(); }

  function handleOpenFolder(selection: DirectorySelection) {
    setProjectRequest({ directory: selection });
  }

  function handleCreateProject() {
    setProjectRequest({ directory: null });
  }

  function handleChooseChatProject(projectId: string | null) {
    const session = chatContext.session;
    if (chatContext.sending || (session?.folderId ?? null) === projectId) return;
    if (session && session.messages.length === 0) chat.moveSession(session.id, projectId);
    else handleCreateChat(projectId);
  }

  function handleConfirmProject(title: string, directory: DirectorySelection) {
    if (!projects.createProject(title, directory, projectRequest?.fromComposer ? 'draft' : 'default')) return;
    setProjectRequest(null);
    setFolderError(null);
  }

  function handleCloseProjectDialog() {
    setProjectRequest(null);
  }

  function handleOpenProjectFolder(projectId: string) {
    if (!workspace.openProject(projectId)) return;
    setFolderError(null);
  }

  function handleFolderError(message: string) {
    setFolderError(message);
  }

  // Chỉ đưa nội dung tab vào bản nháp sau thao tác chia sẻ của người dùng.
  async function handleShareBrowserPage() {
    const capture = window.desktop?.captureBrowserPage;
    if (!capture || sharingBrowserPage) return;
    const destination = chat.activeSessionId;
    setSharingBrowserPage(true);
    try {
      setBrowserShareError(null);
      const page = await capture(browser.state.url);
      const file = new File([`${page.title}\n${page.url}\n\n${page.text}`], 'web-page.txt', { type: 'text/plain' });
      chat.addAttachments([file], 'file', destination);
      handleShowChat();
    } catch (cause) {
      setBrowserShareError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setSharingBrowserPage(false);
    }
  }

  function handleTopbarAttachments(files: File[], kind: ChatAttachmentKind) {
    chat.addAttachments(files, kind);
    handleShowChat();
  }

  function handleReviewChanges(selection: ChatChangeSelection) {
    if (activeChat.session) {
      setOpenMemory(null);
      setChanges({ sessionId: activeChat.session.id, selection });
    }
  }
  function handleToggleMemory(kind: MemoryKind) {
    if (memory.expanded) {
      setOpenMemory(kind);
      void memory.expand?.(kind);
      return;
    }
    setChanges(null);
    setIsFolderOpen(false);
    setIsChatSshFolderOpen(false);
    setOpenMemory(visibleMemory && openMemory === kind ? null : kind);
  }

  function handleToggleFolder() {
    setOpenMemory(null);
    const wasCovered = Boolean(visibleChanges || visibleMemory);
    if (wasCovered) setChanges(null);
    const setFolderOpen = chatUsesSshFolder ? setIsChatSshFolderOpen : setIsFolderOpen;
    setFolderOpen(open => wasCovered || !open);
  }

  function handleOpenSshFile(path: string) {
    if (!sshFolderId) return;
    const relative = path.slice(sshHomeLabel.length + 1);
    sshFolder.select(path);
    sshFiles.open(relative);
    if (chatUsesSshFolder) setChatSshPreviewPath(relative);
  }
  function handleToggleSshFolder() { setIsSshFolderOpen(open => !open); }
  function handleCloseSshFolder() { setIsSshFolderOpen(false); }
  function handleCloseVisibleFolder() {
    if (isSshPage) handleCloseSshFolder();
    else if (visibleMemory) setOpenMemory(null);
    else if (chatUsesSshFolder) setIsChatSshFolderOpen(false);
    else handleCloseFolder();
  }

  function handleCloseFolder() {
    setIsFolderOpen(false);
  }

  function handleClosePanel() {
    setPanelOpenByPath((current) => ({ ...current, [pathname]: false }));
  }

  function handleTogglePanel() {
    setPanelOpenByPath((current) => ({ ...current, [pathname]: !isPanelOpen }));
  }

  function handleSelectLibraryGroup(group: string) {
    const params = new URLSearchParams();
    if (group !== 'all') params.set('group', group);
    navigate({ pathname, search: params.toString() });
  }

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Thanh ngang chứa bộ chọn đính kèm; thanh dọc dùng MainNavigation, nội dung theo Outlet ===
  return (
    <div ref={resize.shellRef} className={`app-shell${isPanelOpen ? '' : ' is-panel-closed'}${visibleMemory ? ' has-folder-window has-memory-window' : visibleFolder ? ' has-folder-window' : ''}${visibleChanges ? ' has-changes-window' : ''}`}>
      <header className="topbar" aria-label={t("Top navigation")}>
        <div className="topbar-toggle-slot">
          {!isColabPage && <button className="navigation-toggle" type="button" onClick={handleTogglePanel} aria-label={t(toggleLabel)} data-tooltip={t(toggleLabel)} aria-expanded={isPanelOpen} aria-controls={panelId}>
            <Icon name="panel" />
          </button>}
        </div>
        <ChatAttachmentMenu variant="topbar" onAdd={handleTopbarAttachments} />
        <WorkspaceViewTabs activeView={isHomePage ? fileViewer.view : null} onChat={handleShowChat} onCode={handleShowCode} onBrowser={handleShowBrowser} />
        <button className="terminal-toggle" type="button" onClick={handleToggleTerminal} aria-expanded={!isSshPage&&!isColabPage&&terminal.open&&!terminal.state.detached} aria-controls="terminal-panel" aria-label={t('Terminal')} data-tooltip={t('Terminal')}><Icon name="terminal" /><span>{t('Terminal')}</span></button>
        <button className="terminal-toggle ssh-nav-button" type="button" onClick={handleShowSsh} aria-current={isSshPage ? 'page' : undefined}>SSH</button>
        <div className="topbar-actions">{windowControls.available && <WindowControls {...windowControls} />}</div>
      </header>
      <aside className="sidebar" aria-label={t("Navigation")}>
        <MainNavigation items={NAVIGATION_ITEMS} currentPath={pathname} />
      </aside>
      <aside ref={panelPresence.ref} id={panelId} className="chat-panel" aria-label={panelLabel} hidden={!panelPresence.visible} inert={!isPanelOpen}>
        <PanelResizeHandle handleRef={resize.chatHandleRef} side="chat" controls={panelId} />
        {isHomePage && <ChatSidebar {...chat} selectSession={handleSelectChat} createSession={handleCreateChat} onCreateProject={handleCreateProject} onOpenProjectFolder={handleOpenProjectFolder} />}
        {isSshPage && <SshSidebar controller={ssh} onAdd={openSshDialog} />}
        {isLibraryPage && <LibrarySidebar activeGroup={libraryGroup} onSelectGroup={handleSelectLibraryGroup} />}
        {isSettingsPage && <SettingsSidebar activeId={settingsSection.id} onSelect={handleSettingsSection} />}
      </aside>
      {detachedChat.error && <p className="chat-action-notice" role="alert">{detachedChat.error}</p>}
      {detachedChat.target && <DetachedChatWindow target={detachedChat.target} context={{...detachedContext,undo:detachedUndo,onOpenProjectSource:detachedSource.open,sourcePreview:detachedSource.file,onCloseSourcePreview:detachedSource.close,onManageModels:()=>navigate(MODELS_SETTINGS_ROUTE), onReconnectModel:()=>navigate(COLAB_RECONNECT_ROUTE)}} />}
      {windowControls.error && <p className="chat-action-notice" role="alert">{windowControls.error}</p>}
      <TooltipLayer />
      {detachedCode.error && <p className="chat-action-notice" role="alert">{t(detachedCode.error)}</p>}
      {fileViewer.storageError && <p className="chat-action-notice" role="alert">{fileViewer.storageError}</p>}
      {projects.storageError && <p className="chat-action-notice" role="alert">{projects.storageError}</p>}
      {chat.storageError && <p className="chat-action-notice" role="alert">{chat.storageError}{chat.conflictSessionIds.length > 0 && <button className="ui-button" type="button" onClick={() => chat.saveAsNewSession()}>{t("Save as new chat")}</button>}</p>}
      <main className="main-content">
        <div ref={pageMotion} className="workspace-main" hidden={terminalFull}>
        <div id="workspace-chat-view" className="workspace-route-view" hidden={isCodeView||isBrowserView}>
        {!isHomePage && !isSshPage && !isSettingsPage && !isColabPage && !isLibraryPage && <header className="screen-heading-toolbar"><FolderPanelToggle isOpen={isFolderOpen} onToggle={handleToggleFolder} /></header>}
        <Outlet context={isSshPage ? { ssh, sshFiles, showSshDialog, closeSshDialog, sshFolderOpen: visibleFolder, toggleSshFolder: handleToggleSshFolder, refreshSshFolder: sshFolderId ? sshFolder.refresh : undefined } : { ...chatContext, sshConnected: chatSshStatus === 'Connected', sourcePreview: chatSshPreview,
          onCloseSourcePreview: () => setChatSshPreviewPath(null), composerContext: isHomePage ? <>
          {ssh.available && <ChatMachineMenu connection={chatSshRow?.profile ?? chatSsh?.connection ?? null}
            onSelectLocal={handleSelectLocalMachine} onOpenServer={profile => { void connectSshFromChat(profile).catch(() => {}); }}
            onAddServer={() => setShowChatSshDialog(true)}
            onOpenConsole={chatSshSession ? () => setShowChatSshConsole(true) : undefined} />}
          <ChatProjectMenu projects={chat.folders} selectedId={chatContext.session?.folderId ?? null}
            disabled={chatContext.sending} onSelect={handleChooseChatProject}
            onCreate={() => setProjectRequest({directory: null, fromComposer: true})} />
          {chatSsh && <ChatMachineStatus status={chatSshStatus} error={chatSsh.error} />}
        </> : undefined, headingActions: <>
          {chatContext.session && <ChatActions key={chatContext.session.id} session={chatContext.session} folders={chat.folders} onRename={chat.renameSession} onPin={chat.togglePin} onBranch={chat.branchSession} onArchive={chat.archiveSession} onDelete={chat.deleteSession} onMove={chat.moveSession} onOpenWindow={detachedChat.openWindow} />}
          {isHomePage && <>
            <MemoryWindowToggle kind="store" isOpen={visibleMemory && openMemory === 'store'} onToggle={() => handleToggleMemory('store')} />
            <MemoryWindowToggle kind="execution" isOpen={visibleMemory && openMemory === 'execution'} onToggle={() => handleToggleMemory('execution')} />
          </>}
          <FolderPanelToggle isOpen={visibleFolder} onToggle={handleToggleFolder} />
        </> }} />
        </div>
        <div id="workspace-code-view" className="workspace-code-view" hidden={!isCodeView}>
          {detachedCode.detached && isCodeView && <section className="code-window">
            <header className="code-window-heading code-detached-heading">
              <FolderPanelToggle isOpen={isFolderOpen} onToggle={handleToggleFolder} />
            </header>
            <div className="code-empty-state">
              <p>{t('Code is open in a separate window.')}</p>
              <button className="ui-button" type="button" onClick={detachedCode.detach}>{t('Show Code window')}</button>
            </div>
          </section>}
          <div className="workspace-code-view" hidden={detachedCode.detached}>{(fileViewer.files.length > 0 || isCodeView) && <Suspense fallback={<p className="code-view-message">{t("Loading Code…")}</p>}><CodeWindow files={fileViewer.files} activeId={fileViewer.activeId} onSelect={handleSelectCodeFile} onClose={handleCloseCodeFile} onReload={fileViewer.reloadFile} onEdit={fileViewer.editFile} mode={fileViewer.mode} onMode={fileViewer.setFolderMode} onSave={fileViewer.saveFile} headingActions={<>
        {detachedCode.available && <button className="ui-icon-button" type="button" onClick={detachedCode.detach}
          aria-label={t('Open Code in separate window')} data-tooltip={t('Open Code in separate window')}><Icon name="open-window" /></button>}
        <FolderPanelToggle isOpen={isFolderOpen} onToggle={handleToggleFolder} />
      </>} /></Suspense>}</div></div>
        <div id="workspace-browser-view" className="workspace-browser-view" hidden={!isBrowserView}>{browserShareError && <p className="ui-field-error" role="alert">{t(browserShareError)}</p>}{browserMounted && <BrowserWindow active={isBrowserView&&!terminalFull} browser={browser} headingActions={<>
          {window.desktop?.captureBrowserPage && <button type="button" className="ui-button" disabled={sharingBrowserPage || !browser.state.url || browser.state.loading || browser.state.detached}
            onClick={handleShareBrowserPage}><Icon name="file" />{t('Attach page to chat')}</button>}
          <FolderPanelToggle isOpen={isFolderOpen} onToggle={handleToggleFolder} />
        </>} />}</div>
        </div>
        {!isSshPage && !isColabPage && <TerminalPanel controller={terminal} />}
      </main>
      {isHomePage && !isBrowserView && !isCodeView && !terminalFull && !projectRequest && <>
        {showChatSshDialog ? <SshDialog onConnect={connectSshFromChat} onClose={() => setShowChatSshDialog(false)} />
          : chatSshSession && chatSshServer && chatSshPrompt != null
            ? <SshPasswordDialog key={`${chatSshSession.id}:${chatSshPrompt}`} id={chatSshSession.id}
                server={chatSshServer} prompt={chatSshPrompt} respond={ssh.respondSshPassword} />
            : showChatSshConsole && chatSshSession
              ? <ChatSshConsole controller={ssh} session={chatSshSession} onClose={() => setShowChatSshConsole(false)} />
              : null}
      </>}
      {chatUsesSshFolder && sshFiles.error && <p className="chat-action-notice" role="alert">{t(sshFiles.error)}</p>}
      {projectRequest && <ProjectDialog initialDirectory={projectRequest.directory} onConfirm={handleConfirmProject} onClose={handleCloseProjectDialog} />}
      {visibleChanges && <Suspense fallback={null}><ChatChangesPanel messages={activeChat.session?.messages ?? []} selection={visibleChanges} restored={chatUndo.restored} onSelect={handleReviewChanges} onClose={() => setChanges(null)} /></Suspense>}
      {visibleMemory ? <MemoryWindow
        key={openMemory}
        data={memory.data}
        onExpand={memory.expand ? () => { void memory.expand?.(); } : undefined}
        error={memory.error}
        onClose={() => setOpenMemory(null)}
        resizeHandle={<PanelResizeHandle handleRef={resize.folderHandleRef} side="folder" controls="memory-window" />}
      /> : usesSshFolder ? <FolderWindow key="ssh" showHeadingIcon={!chatUsesSshFolder} resizeHandle={<PanelResizeHandle handleRef={resize.folderHandleRef} side="folder" controls="folder-window" />}
        projectTitle={remoteFolderRow?.profile.name || remoteFolderRow?.profile.host
          || (chatUsesSshFolder && (chatSsh.connection.name || chatSsh.connection.host)) || t('Remote folder')}
        navigation={chatUsesSshFolder && <ChatSshFolderTabs servers={chatSshServers} selectedKey={chatSshKey}
          onSelect={selectChatSshServer} onAdd={() => setShowChatSshDialog(true)} />}
        root={sshFolder.root} selectedPath={sshFolder.selectedPath}
        isOpen={visibleFolder} error={chatUsesSshFolder && chatSshStatus === 'Connecting' ? null : sshFolder.error}
        onExpand={sshFolder.expand} loading={sshFolder.loading || (chatUsesSshFolder && chatSshStatus === 'Connecting')}
        loadingPaths={sshFolder.loadingPaths} expandedPaths={sshFolder.expandedPaths}
        onToggleBranch={sshFolder.toggleBranch} treeKey={sshFolderId ?? undefined} onSelectPath={handleOpenSshFile} onRefresh={sshFolderId ? sshFolder.refresh : undefined}
        onError={handleFolderError} onClose={handleCloseVisibleFolder} /> : <FolderWindow key={folderPanelKey} resizeHandle={<PanelResizeHandle handleRef={resize.folderHandleRef} side="folder" controls="folder-window" />} projectTitle={activeProject?.title} root={workspace.root} selectedPath={workspace.selectedPath} isOpen={visibleFolder} error={folderError ?? workspace.error} onRetry={workspace.activeProjectId ? () => handleOpenProjectFolder(workspace.activeProjectId!) : undefined} onExpand={workspace.loadBranch} loading={workspace.loading} loadingPaths={workspace.loadingPaths} expandedPaths={workspace.expandedPaths} onToggleBranch={workspace.toggleBranch} onSelectPath={handleSelectFile} onOpenFolder={handleOpenFolder} onError={handleFolderError} onClose={handleCloseFolder} onMutation={workspace.canMutate ? handleWorkspaceMutation : undefined} onEditFile={handleEditTreeFile} onValidateTrash={workspaceFilesAt}
          clipboard={workspace.folderClipboard} onCopyEntries={workspace.canMutate ? workspace.copyEntries : undefined} onPasteEntry={workspace.canMutate ? handlePasteTreeEntry : undefined} />}
    </div>
  );
}
