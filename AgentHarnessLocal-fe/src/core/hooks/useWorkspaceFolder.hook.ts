// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Capability gốc thư mục đến từ native, không nhận đường dẫn renderer ===
import { useEffect, useMemo, useRef, useState } from 'react';
import { FOLDER_SYNC_INTERVAL_MS } from '../../config/folder.config';
import type { CodeFileSource, DirectorySelection, FileTreeNode, FolderClipboard, FolderClipboardEntry, FolderClipboardMode, WorkspaceEntryOperation } from '../../config/folder.config';
import { mergeFolderListing } from '../utils/mergeFolderListing.util';
import { buildFileTree } from '../utils/buildFileTree.util';
import { reopenWhenReady } from '../services/reopenProject.service';
import { persistStorageMutation } from '../services/sessionPersistence.service';

export function useWorkspaceFolder() {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Giữ capability theo dự án và theo dõi lần mở đang chạy ===
  const [selectionsByProject, setSelectionsByProject] = useState<Record<string, DirectorySelection>>({});
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [folderClipboard, setFolderClipboard] = useState<FolderClipboard | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedPaths, setExpandedPaths] = useState<ReadonlySet<string>>(() => new Set());
  const [loadingPaths, setLoadingPaths] = useState<string[]>([]);
  const active = useRef<string | null>(null);
  const request = useRef(0);
  const branchRequests = useRef(new Map<string, symbol>());
  const selections = useRef(selectionsByProject);
  selections.current = selectionsByProject;
  const mounted = useRef(true);
  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Dựng cây từ các nhánh đã tải của dự án đang mở ===
  const selection = activeProjectId ? selectionsByProject[activeProjectId] : undefined;
  const root = useMemo(() => selection ? buildFileTree(selection) : null, [selection]);
  const reportError = (cause: unknown) => { if (mounted.current) setError(cause instanceof Error ? cause.message : String(cause)); };

  // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Phiên đang chọn quyết định dự án; không khôi phục cây gần nhất độc lập ===
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; request.current++; };
  }, []);
  useEffect(() => {
    if (request.current && window.desktop?.saveState) void persistStorageMutation('state-active-project', () => window.desktop!.saveState!({activeProjectId})).catch(reportError);
  }, [activeProjectId]);

  useEffect(() => window.desktop?.onWorkspaceChanged?.(({ projectId, relativeParent }) => {
    const selection = selections.current[projectId];
    if (!selection?.workspaceId) return;
    void refreshDirectory(projectId, selection, relativeParent, 'change');
  }), []);

  useEffect(() => {
    if (!activeProjectId || window.desktop?.runtime !== 'tauri' || !window.desktop.listDirectory) return;
    const projectId = activeProjectId;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    async function sync() {
      const selection = selections.current[projectId];
      if (selection?.workspaceId) {
        const prefix = `${selection.name}/`;
        const openPaths = Array.from(expandedPaths)
          .filter(path => path.startsWith(prefix))
          .map(path => path.slice(prefix.length));
        for (const relativePath of ['', ...openPaths]) {
          if (stopped || active.current !== projectId || selections.current[projectId]?.workspaceId !== selection.workspaceId) break;
          await refreshDirectory(projectId, selections.current[projectId], relativePath, 'poll');
        }
      }
      if (!stopped) timer = setTimeout(() => void sync(), FOLDER_SYNC_INTERVAL_MS);
    }
    timer = setTimeout(() => void sync(), FOLDER_SYNC_INTERVAL_MS);
    return () => { stopped = true; clearTimeout(timer); };
  }, [activeProjectId, expandedPaths]);

  // === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Mở cây dự án và theo dõi các nhánh đang hiển thị ===
  // Gắn lựa chọn đã được native xác thực vào đúng dự án.
  function install(projectId: string, selection: DirectorySelection) {
    setSelectionsByProject(current => ({ ...current, [projectId]: selection }));
    setSelectedPath(null);
  }
  // Bỏ cây đang hiển thị và vô hiệu hóa tác vụ mở của phiên cũ, giữ cache theo dự án.
  function closeProject() {
    request.current++;
    active.current = null;
    setActiveProjectId(null);
    setSelectedPath(null);
    setLoading(false);
    setError(null);
    setLoadingPaths([]);
    setExpandedPaths(new Set());
  }
  function forgetProject(id: string) {
    if (active.current === id) closeProject();
    setSelectionsByProject(current => {
      if (!current[id]) return current;
      const next = { ...current };
      delete next[id];
      return next;
    });
    setFolderClipboard(current => current?.entries.some(entry => entry.projectId === id) ? null : current);
  }
  // Mở gốc thư mục mới chọn và vô hiệu hóa kết quả mở cũ còn đang chạy.
  function openFolder(projectId: string, selection: DirectorySelection) {
    request.current++;
    install(projectId, selection);
    setExpandedPaths(new Set());
    active.current = projectId;
    setActiveProjectId(projectId);
    setError(null);
    setLoading(false);
  }
  // Giữ facade đồng bộ cho MainLayout trong khi native mở lại capability bất đồng bộ.
  function openProject(projectId: string) {
    const bridge = typeof window === 'undefined' ? undefined : window.desktop;
    if (!selectionsByProject[projectId] && !bridge?.reopenProject) return false;
    const current = ++request.current;
    active.current = projectId;
    setActiveProjectId(projectId);
    setSelectedPath(null);
    setError(null);
    if (selectionsByProject[projectId]) { setLoading(false); return true; }
    setLoading(true);
    const isCurrent = () => mounted.current && current === request.current;
    void reopenWhenReady(() => bridge!.reopenProject!(projectId), isCurrent).then(selection => {
      if (selection && isCurrent()) install(projectId, selection);
    }).catch(cause => { if (current === request.current) reportError(cause); }).finally(() => {
      if (mounted.current && current === request.current) setLoading(false);
    });
    return true;
  }
  // Theo dõi các nhánh đang hiển thị để chỉ kiểm tra thay đổi ở những nhánh này.
  function toggleBranch(path: string, open: boolean) {
    setExpandedPaths(current => {
      if (current.has(path) === open) return current;
      if (open) return new Set([...current, path]);
      return new Set([...current].filter(candidate => candidate !== path && !candidate.startsWith(`${path}/`)));
    });
  }

  // Đọc nhánh vừa được tạo trên ổ đĩa sau khi cây dự án đã mở.
  async function loadBranch(nodePath: string) {
    const projectId = activeProjectId;
    const selection = projectId ? selectionsByProject[projectId] : undefined;
    if (!projectId || !root || !selection || !nodePath.startsWith(`${root.name}/`)) return;
    await refreshDirectory(projectId, selection, nodePath.slice(root.name.length + 1), 'expand');
  }

  async function refreshDirectory(projectId: string, selection: DirectorySelection, relativePath: string, source: 'expand' | 'change' | 'poll') {
    const listDirectory = window.desktop?.listDirectory;
    const workspaceId = selection.workspaceId;
    if (!workspaceId || !listDirectory) return;
    const directory = relativePath ? selection.entries.find(entry => entry.relativePath === relativePath) : undefined;
    if (source === 'poll' && relativePath && (!directory?.loaded || directory.unreadable)) return;
    const key = JSON.stringify([projectId, workspaceId, relativePath]);
    const nodePath = relativePath ? `${selection.name}/${relativePath}` : selection.name;
    if (source !== 'change' && branchRequests.current.has(key)) return;
    const listing = Symbol();
    branchRequests.current.set(key, listing);
    if (source === 'expand') setLoadingPaths(paths => [...paths, nodePath]);
    try {
      const listingVersion = source === 'poll'
        ? relativePath ? directory?.listingVersion : selection.listingVersion
        : undefined;
      const result = await listDirectory({ workspaceId, relativePath, listingVersion });
      if ('unchanged' in result) return;
      if (!mounted.current || branchRequests.current.get(key) !== listing) return;
      setSelectionsByProject(current => {
        const latest = current[projectId];
        if (!latest || latest.workspaceId !== workspaceId) return current;
        return { ...current, [projectId]: { ...latest, entries: mergeFolderListing(latest.entries, relativePath, result.entries, result.listingVersion),
          listingVersion: relativePath ? latest.listingVersion : result.listingVersion } };
      });
      if (source === 'expand' && active.current === projectId) setError(null);
    } catch (cause) {
      if (source === 'expand' && branchRequests.current.get(key) === listing && active.current === projectId) reportError(cause);
    } finally {
      if (branchRequests.current.get(key) === listing) {
        branchRequests.current.delete(key);
        if (mounted.current && active.current === projectId) setLoadingPaths(paths => paths.filter(path => path !== nodePath));
      }
    }
  }
  // Tạo nguồn đọc thuộc capability của dự án đang mở, không cấp quyền đường dẫn mới.
  function getFileSource(nodePath: string): CodeFileSource | null {
    if (!activeProjectId || !root) return null;
    const selection = selectionsByProject[activeProjectId];
    const prefix = `${root.name}/`;
    if (!selection || !nodePath.startsWith(prefix)) return null;
    const relativePath = nodePath.slice(prefix.length);
    const readable = selection.fileSources && Object.hasOwn(selection.fileSources, relativePath) ? selection.fileSources[relativePath] : undefined;
    return {projectId: activeProjectId, id:`${activeProjectId}:${nodePath}`, name:relativePath.split('/').pop() ?? relativePath, path:nodePath, workspaceId:selection.workspaceId, relativePath,
      ...(readable && 'arrayBuffer' in readable ? {browserFile:readable as File} : readable ? {browserHandle:readable} : {})};
  }
  const canMutate = !!selection?.workspaceId && typeof window !== 'undefined' && !!window.desktop?.mutateWorkspaceEntry;

  function copyEntries(mode: FolderClipboardMode, nodes: FileTreeNode[]) {
    if (!activeProjectId || !selection?.workspaceId || !window.desktop?.transferWorkspaceEntry || !nodes.length) return;
    const { workspaceId, name } = selection;
    setFolderClipboard({ mode, entries: nodes.map(node => ({
      projectId: activeProjectId, workspaceId, node, relativePath: node.path.slice(name.length + 1),
    })) });
  }

  async function pasteEntry(mode: FolderClipboardMode, source: FolderClipboardEntry, path: string, keepBoth: boolean) {
    const transfer = window.desktop?.transferWorkspaceEntry;
    const projectId = activeProjectId;
    if (!transfer || !projectId || !selection?.workspaceId) throw new Error('Choose a folder first.');
    const prefix = `${selection.name}/`;
    if (path !== selection.name && !path.startsWith(prefix)) throw new Error('Choose a folder first.');
    const relativePath = path === selection.name ? '' : path.slice(prefix.length);
    const result = await transfer({
      mode, sourceWorkspaceId: source.workspaceId, sourcePath: source.relativePath,
      destinationWorkspaceId: selection.workspaceId, destinationPath: relativePath,
      directory: source.node.kind === 'directory', keepBoth,
    });
    if (result.status === 'conflict') return result;
    if (mode === 'cut') {
      setFolderClipboard(current => {
        if (current?.mode !== 'cut') return current;
        const entries = current.entries.filter(entry => entry !== source);
        return entries.length ? {mode: 'cut', entries} : null;
      });
      const previous = selections.current[source.projectId];
      if (previous?.workspaceId === source.workspaceId) {
        const sourceParent = source.relativePath.split('/').slice(0, -1).join('/');
        if (source.projectId !== projectId || sourceParent !== relativePath) {
          await refreshDirectory(source.projectId, previous, sourceParent, 'change');
        }
      }
    }
    if (active.current === projectId) toggleBranch(path, true);
    await refreshDirectory(projectId, selection, relativePath, 'change');
    return result;
  }

  async function mutateEntry(path: string, entry: WorkspaceEntryOperation) {
    const mutate = window.desktop?.mutateWorkspaceEntry;
    const projectId = activeProjectId;
    if (!mutate || !projectId || !selection?.workspaceId) throw new Error('Choose a folder first.');
    const prefix = `${selection.name}/`;
    if (path !== selection.name && !path.startsWith(prefix)) throw new Error('Choose a folder first.');
    const relativePath = path === selection.name ? '' : path.slice(prefix.length);
    const creating = entry.operation === 'create-file' || entry.operation === 'create-folder';
    const relativeParent = creating ? relativePath : relativePath.split('/').slice(0, -1).join('/');
    await mutate({ ...entry, workspaceId: selection.workspaceId, relativePath });
    if (active.current === projectId && creating) toggleBranch(path, true);
    await refreshDirectory(projectId, selection, relativeParent, 'change');
    if (active.current !== projectId || !('name' in entry)) return null;
    return [selection.name, relativeParent, entry.name].filter(Boolean).join('/');
  }

  return {getFileSource, root, activeProjectId, selectedPath, openFolder, openProject, closeProject, forgetProject, loadBranch, loading, error, loadingPaths, expandedPaths, toggleBranch, canMutate, mutateEntry, folderClipboard, copyEntries, pasteEntry, selectPath:setSelectedPath};
}
