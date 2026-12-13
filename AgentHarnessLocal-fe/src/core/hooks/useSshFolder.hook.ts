// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Điều phối cây từ phiên SSH được chọn ===
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { RemoteFolderEntry } from '../../config/folder.config';
import { SSH_FOLDER_CACHE_MAX_ENTRIES } from '../../config/folder.config';
import { buildFileTree } from '../utils/buildFileTree.util';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Cây và lựa chọn riêng theo phiên SSH ===
interface FolderSnapshot {
  listings: ReadonlyMap<string, RemoteFolderEntry[]>;
  expanded: ReadonlySet<string>;
  loading: string[];
  selected: string | null;
  error: string | null;
}

const EMPTY: FolderSnapshot = {
  listings: new Map(), expanded: new Set(), loading: [], selected: null, error: null,
};

export function useSshFolder(id: string | null, open: boolean, homeLabel: string, liveIds: string[]) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Mỗi phiên nhận phản hồi vào cây của chính nó ===
  const [snapshots, setSnapshots] = useState<ReadonlyMap<string, FolderSnapshot>>(() => new Map());
  const requests = useRef(new Map<string, Map<string, symbol>>());
  const bridge = typeof window === 'undefined' ? undefined : window.desktop?.listSshFolder;

  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Dùng chung cây và thứ tự sắp xếp với Folder ===
  const current = (id && snapshots.get(id)) || EMPTY;
  const root = useMemo(() => {
    if (!current.listings.has('')) return null;
    const entries = Array.from(current.listings, ([parent, children]) => children.map(child => {
      const relativePath = parent ? `${parent}/${child.name}` : child.name;
      return { relativePath, kind: child.directory ? 'directory' as const : 'file' as const,
        loaded: child.directory && current.listings.has(relativePath) };
    })).flat();
    return buildFileTree({ name: homeLabel, entries });
  }, [current.listings, homeLabel]);

  // === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Cập nhật đúng cache, kể cả khi đã chuyển sang máy khác ===
  // Sao chép snapshot của đúng phiên để React hiển thị ngay khi quay lại.
  const update = useCallback((session: string, apply: (snapshot: FolderSnapshot) => FolderSnapshot) => {
    setSnapshots(previous => {
      const old = previous.get(session) ?? EMPTY;
      const next = apply(old);
      return old === next ? previous : new Map(previous).set(session, next);
    });
  }, []);

  // Một yêu cầu trên mỗi đường dẫn. Làm mới hoặc đóng phiên vô hiệu hóa các token cũ.
  const load = useCallback(async (session: string, path: string) => {
    if (!bridge) return;
    let inflight = requests.current.get(session);
    if (!inflight) requests.current.set(session, inflight = new Map());
    if (inflight.has(path)) return;
    const token = Symbol();
    inflight.set(path, token);
    update(session, old => ({ ...old, loading: [...old.loading.filter(item => item !== path), path], error: null }));
    try {
      const entries = await bridge(session, path);
      if (requests.current.get(session)?.get(path) !== token) return;
      update(session, old => {
        const listings = new Map(old.listings).set(path, entries);
        const count = Array.from(listings.values()).reduce((total, branch) => total + branch.length, 0);
        return count > SSH_FOLDER_CACHE_MAX_ENTRIES
          ? { ...old, error: 'Remote folder cache is full. Refresh to load a new tree.' }
          : { ...old, listings };
      });
    } catch (error) {
      if (requests.current.get(session)?.get(path) === token) {
        update(session, old => ({ ...old, error: String(error) }));
      }
    } finally {
      if (requests.current.get(session)?.get(path) === token) {
        inflight.delete(path);
        update(session, old => ({ ...old, loading: old.loading.filter(item => item !== path) }));
      }
    }
  }, [bridge, update]);

  // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Chỉ đọc home lần đầu; giải phóng cache của kết nối đã kết thúc ===
  useEffect(() => {
    if (open && id && !current.listings.has('') && !current.error) void load(id, '');
  }, [open, id, current.listings, current.error, load]);

  useEffect(() => {
    for (const session of requests.current.keys()) {
      if (!liveIds.includes(session)) requests.current.delete(session);
    }
    setSnapshots(previous => {
      if ([...previous.keys()].every(session => liveIds.includes(session))) return previous;
      return new Map([...previous].filter(([session]) => liveIds.includes(session)));
    });
  }, [liveIds]);

  useEffect(() => () => requests.current.clear(), []);

  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Lưu nhánh mở, làm mới hoặc đánh dấu file ===
  function expand(path: string) {
    if (!id) return;
    const relative = path.slice(homeLabel.length + 1);
    if (!current.listings.has(relative)) void load(id, relative);
  }

  function toggleBranch(path: string, expanded: boolean) {
    if (!id) return;
    const relative = path.slice(homeLabel.length + 1);
    if (!relative) return;
    update(id, old => {
      if (old.expanded.has(relative) === expanded) return old;
      const next = new Set(old.expanded);
      if (expanded) next.add(relative);
      else next.delete(relative);
      return { ...old, expanded: next };
    });
  }

  function refresh() {
    if (!id) return;
    requests.current.delete(id);
    update(id, () => EMPTY);
    void load(id, '');
  }

  function select(path: string) {
    if (id) update(id, old => ({ ...old, selected: path.slice(homeLabel.length + 1) }));
  }

  return {
    root: id ? root : null,
    loading: current.loading.includes(''),
    loadingPaths: current.loading.filter(Boolean).map(path => `${homeLabel}/${path}`),
    expandedPaths: new Set([...current.expanded].map(path => `${homeLabel}/${path}`)),
    error: id ? current.error : 'Connect to the SSH server to browse its folders.',
    selectedPath: current.selected ? `${homeLabel}/${current.selected}` : null,
    expand, toggleBranch, refresh, select,
  };
}
