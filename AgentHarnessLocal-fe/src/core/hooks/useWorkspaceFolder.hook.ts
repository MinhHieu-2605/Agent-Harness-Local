// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Capability gốc thư mục đến từ native, không nhận đường dẫn renderer ===
import { useEffect, useMemo, useRef, useState } from 'react';
import type { CodeFileSource, DirectorySelection } from '../../config/folder.config';
import { buildFileTree } from '../utils/buildFileTree.util';
import { persistStorageMutation } from '../services/sessionPersistence.service';

export function useWorkspaceFolder() {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Giữ capability theo dự án và theo dõi lần mở đang chạy ===
  const [selectionsByProject, setSelectionsByProject] = useState<Record<string, DirectorySelection>>({});
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadingPaths, setLoadingPaths] = useState<string[]>([]);
  const active = useRef<string | null>(null);
  const request = useRef(0);
  const branchRequests = useRef(new Set<string>());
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

  // === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Mở capability và chỉ tải nhánh người dùng yêu cầu ===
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
  }
  // Mở gốc thư mục mới chọn và vô hiệu hóa kết quả mở cũ còn đang chạy.
  function openFolder(projectId: string, selection: DirectorySelection) {
    request.current++;
    install(projectId, selection);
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
    void bridge!.reopenProject!(projectId).then(selection => {
      if (mounted.current && current === request.current) install(projectId, selection);
    }).catch(cause => { if (current === request.current) reportError(cause); }).finally(() => {
      if (mounted.current && current === request.current) setLoading(false);
    });
    return true;
  }
  // Tải một cấp con và đánh dấu nhánh hoàn tất, không quét đệ quy.
  async function loadBranch(nodePath: string) {
    const projectId = activeProjectId;
    const selection = projectId ? selectionsByProject[projectId] : undefined;
    const bridge = typeof window === 'undefined' ? undefined : window.desktop;
    if (!projectId || !root || !selection?.workspaceId || !bridge?.listDirectory || !nodePath.startsWith(`${root.name}/`)) return;
    const key = `${projectId}:${nodePath}`;
    if (branchRequests.current.has(key)) return;
    const relativePath = nodePath.slice(root.name.length + 1);
    branchRequests.current.add(key);
    setLoadingPaths(paths => [...paths, nodePath]);
    try {
      const result = await bridge.listDirectory({workspaceId: selection.workspaceId, relativePath});
      if (!mounted.current) return;
      setSelectionsByProject(current => {
        const latest = current[projectId];
        if (!latest || latest.workspaceId !== selection.workspaceId) return current;
        const children = result.entries;
        const entries = [...latest.entries.filter(entry => !entry.relativePath.startsWith(`${relativePath}/`)).map(entry => entry.relativePath === relativePath ? {...entry, loaded:true, unreadable:false} : entry), ...children];
        const updated = {...latest, entries};
        return {...current, [projectId]: updated};
      });
      setError(null);
    } catch (cause) { if (active.current === projectId) reportError(cause); }
    finally {
      branchRequests.current.delete(key);
      if (mounted.current) setLoadingPaths(paths => paths.filter(path => path !== nodePath));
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
  return {getFileSource, root, activeProjectId, selectedPath, openFolder, openProject, closeProject, loadBranch, loading, error, loadingPaths, selectPath:setSelectedPath};
}
