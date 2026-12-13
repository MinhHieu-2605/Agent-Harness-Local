// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Cửa sổ cây nhận dữ liệu và trạng thái từ layout ===
import { useMotionPresence } from '../../effects/useMotionPresence.effect';
import { useTranslation } from '../../effects/useTranslation.effect';
import type { ReactNode } from 'react';
import type { DirectorySelection, FileTreeDirectory } from '../../config/folder.config';
import { Icon } from '../ui/Icon';
import { FileTreeItem } from './FileTreeItem';
import { FolderPicker } from './FolderPicker';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Không đọc API hoặc state nghiệp vụ trong cửa sổ ===
interface FolderWindowProps {
  resizeHandle?: ReactNode;
  onExpand?: (path: string) => void;
  loading?: boolean;
  loadingPaths?: string[];
  expandedPaths?: ReadonlySet<string>;
  onToggleBranch?: (path: string, open: boolean) => void;
  treeKey?: string;
  root: FileTreeDirectory | null;
  projectTitle?: string;
  selectedPath: string | null;
  isOpen: boolean;
  error: string | null;
  onSelectPath: (path: string) => void;
  onRefresh?: () => void;
  onOpenFolder?: (selection: DirectorySelection) => void;
  onError: (message: string) => void;
  onClose: () => void;
}

export function FolderWindow({ onExpand, loading, loadingPaths, expandedPaths, onToggleBranch, treeKey, resizeHandle, root, projectTitle, selectedPath, isOpen, error, onSelectPath, onOpenFolder, onRefresh, onError, onClose }: FolderWindowProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Ngôn ngữ giao diện dùng chung ===
  const t = useTranslation();
  const presence=useMotionPresence<HTMLElement>(isOpen,'right');
  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Không tạo tên hoặc dữ liệu mẫu ===
  const title = projectTitle ?? root?.name ?? t("Folder");

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Cửa sổ độc lập với danh sách phiên chat và route ===
  return (
    <aside ref={presence.ref} id="folder-window" className="folder-window" aria-label={t("Folder window")} hidden={!presence.visible} inert={!isOpen}>
      {resizeHandle}
      <header className="folder-window-heading">
        <h2 data-tooltip={title}><Icon name="folder" /><span>{title}</span></h2>
        <div className="folder-window-actions">
          {onOpenFolder && <FolderPicker onSelect={onOpenFolder} onError={onError} iconOnly />}
          {onRefresh && <button className="ui-icon-button" type="button" disabled={loading} onClick={onRefresh}
            aria-label={t("Refresh remote folder")} data-tooltip={t("Refresh remote folder")}><Icon name="refresh" /></button>}
          <button className="ui-icon-button" type="button" onClick={onClose} aria-label={t("Close folder window")} data-tooltip={t("Close folder window")}><Icon name="close" /></button>
        </div>
      </header>
      {loading && <p className="folder-window-status" role="status">{t("Loading folder…")}</p>}
      {error && <p className="folder-window-error" role="alert">{t(error)}</p>}
      <div className="file-tree-scroll">
        {root && <ul className="file-tree-root" aria-label={t("File tree")}><FileTreeItem key={treeKey ?? root.path} node={root} isRoot selectedPath={selectedPath} onSelect={onSelectPath} onExpand={onExpand} loadingPaths={loadingPaths} expandedPaths={expandedPaths} onToggleBranch={onToggleBranch} /></ul>}
      </div>
    </aside>
  );
}
