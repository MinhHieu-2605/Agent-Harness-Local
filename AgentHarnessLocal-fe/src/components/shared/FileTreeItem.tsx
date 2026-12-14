// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Cây chỉ nhận dữ liệu và callback, không truy cập filesystem ===
import { useTranslation } from '../../effects/useTranslation.effect';
import type { FileTreeNode } from '../../config/folder.config';
import { getFileIcon } from '../../core/utils/getFileIcon.util';
import { Icon } from '../ui/Icon';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Mỗi dòng tự hiển thị thư mục hoặc file ===
interface FileTreeItemProps {
  node: FileTreeNode;
  selectedPath: string | null;
  onSelect: (path: string) => void;
  isRoot?: boolean;
  onExpand?: (path: string) => void;
  loadingPaths?: string[];
  expandedPaths?: ReadonlySet<string>;
  onToggleBranch?: (path: string, open: boolean) => void;
}

export function FileTreeItem({ node, selectedPath, onSelect, isRoot = false, onExpand, loadingPaths = [], expandedPaths, onToggleBranch }: FileTreeItemProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Ngôn ngữ giao diện dùng chung ===
  const t = useTranslation();
  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Trạng thái dòng lấy từ lựa chọn của cửa sổ ===
  const fileIcon = node.kind === 'file' ? getFileIcon(node.name) : 'file';
  const iconClass = fileIcon === 'file' ? '' : 'file-type-icon';
  const isExpanded = isRoot || expandedPaths?.has(node.path);
  const isSelected = selectedPath === node.path;

  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Chọn dòng file, không sửa nội dung file ===
  function handleExpand(event: React.ToggleEvent<HTMLDetailsElement>) {
    const open = event.currentTarget.open;
    if (!isRoot) onToggleBranch?.(node.path, open);
    if (open && node.kind === 'directory' && node.loaded === false) onExpand?.(node.path);
  }
  function handleSelect() {
    onSelect(node.path);
  }

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Nhánh file trước; thư mục dùng disclosure gốc hỗ trợ bàn phím ===
  if (node.kind === 'file') {
    return <li><button className={`file-tree-file${isSelected ? ' is-active' : ''}`} type="button" onClick={handleSelect} data-tooltip={node.path} aria-current={isSelected ? 'true' : undefined}><Icon name={fileIcon} className={iconClass} /><span>{node.name}</span></button></li>;
  }
  return (
    <li>
      <details className="file-tree-directory" open={isExpanded} onToggle={handleExpand}>
        <summary data-tooltip={node.path}>
          <Icon name="chevron" className="file-tree-chevron" />
          <Icon name="folder" className="file-tree-folder-closed" />
          <Icon name="folder-open" className="file-tree-folder-open" />
          <span>{node.name}</span>
          {node.unreadable && <span className="file-tree-unreadable">{t("Unreadable")}</span>}
        </summary>
        <ul className="file-tree-children">
          {loadingPaths.includes(node.path) && <li role="status">{t("Loading…")}</li>}
          {(expandedPaths === undefined || isExpanded) && node.children.map((child) => <FileTreeItem key={child.path} node={child} selectedPath={selectedPath} onSelect={onSelect} onExpand={onExpand} loadingPaths={loadingPaths} expandedPaths={expandedPaths} onToggleBranch={onToggleBranch} />)}
        </ul>
      </details>
    </li>
  );
}
