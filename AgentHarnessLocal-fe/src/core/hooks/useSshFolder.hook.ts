// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Điều phối cây từ phiên SSH được chọn ===
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { RemoteFolderEntry } from '../../config/folder.config';
import { buildFileTree } from '../utils/buildFileTree.util';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Cache một cây theo phiên thực thi ===
interface FolderSnapshot {
  scope: string | null;
  listings: ReadonlyMap<string, RemoteFolderEntry[]>;
  loading: string[];
  error: string | null;
}

const EMPTY: FolderSnapshot = { scope: null, listings: new Map(), loading: [], error: null };

export function useSshFolder(id: string | null, open: boolean, homeLabel: string) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Mỗi lượt mở bỏ qua phản hồi của máy cũ ===
  const [snapshot, setSnapshot] = useState(EMPTY);
  const [selected, setSelected] = useState<{ id: string; path: string } | null>(null);
  const generation = useRef(0);
  const requests = useRef(new Map<string, number>());
  const bridge = typeof window === 'undefined' ? undefined : window.desktop?.listSshFolder;

  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Dùng chung cây và thứ tự sắp xếp với Folder ===
  const current = snapshot.scope === id ? snapshot : EMPTY;
  const root = useMemo(() => {
    if (!current.listings.has('')) return null;
    const entries = Array.from(current.listings, ([parent, children]) => children.map(child => {
      const relativePath = parent ? `${parent}/${child.name}` : child.name;
      return { relativePath, kind: child.directory ? 'directory' as const : 'file' as const,
        loaded: child.directory && current.listings.has(relativePath) };
    })).flat();
    return buildFileTree({ name: homeLabel, entries });
  }, [current.listings, homeLabel]);

  // === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Đọc một nhánh qua IPC và hợp nhất kết quả ===
  // Chỉ nhận phản hồi còn thuộc lượt mở hiện hành.
  const load = useCallback(async (path: string, reset = false) => {
    if (!id || !bridge || requests.current.has(path)) return;
    const token = generation.current;
    requests.current.set(path, token);
    setSnapshot(previous => ({
      scope: id,
      listings: !reset && previous.scope === id ? previous.listings : EMPTY.listings,
      loading: [...(!reset && previous.scope === id ? previous.loading : []), path],
      error: null,
    }));
    try {
      const entries = await bridge(id, path);
      if (generation.current !== token) return;
      setSnapshot(previous => ({
        ...previous, listings: new Map(previous.listings).set(path, entries),
      }));
    } catch (error) {
      if (generation.current === token) {
        setSnapshot(previous => ({ ...previous, error: String(error) }));
      }
    } finally {
      if (requests.current.get(path) === token) requests.current.delete(path);
      if (generation.current === token) {
        setSnapshot(previous => ({ ...previous, loading: previous.loading.filter(item => item !== path) }));
      }
    }
  }, [id, bridge]);

  // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Đọc thư mục home khi mở panel hoặc đổi máy ===
  useEffect(() => {
    if (open && id) void load('', true);
    return () => {
      generation.current++;
      requests.current.clear();
    };
  }, [open, id, load]);

  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Mở nhánh, làm mới hoặc đánh dấu file ===
  function expand(path: string) { void load(path.slice(homeLabel.length + 1)); }
  function refresh() {
    generation.current++;
    requests.current.clear();
    setSnapshot(EMPTY);
    void load('', true);
  }
  function select(path: string) { if (id) setSelected({ id, path }); }

  return {
    root: id ? root : null,
    loading: current.loading.includes(''),
    loadingPaths: current.loading.filter(Boolean).map(path => `${homeLabel}/${path}`),
    error: id ? current.error : 'Connect to the SSH server to browse its folders.',
    selectedPath: selected && selected.id === id ? selected.path : null,
    expand, refresh, select,
  };
}
