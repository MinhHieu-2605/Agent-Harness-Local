// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Cây chỉ nhận dữ liệu và callback, không truy cập filesystem ===
import { useTranslation } from '../../effects/useTranslation.effect';
import { useRef } from 'react';
import type { KeyboardEvent, MouseEvent } from 'react';
import type { FileTreeNode, FolderTreeAction } from '../../config/folder.config';
import { getFileIcon } from '../../core/utils/getFileIcon.util';
import { Icon } from '../ui/Icon';
import { ActionMenu } from '../ui/ActionMenu';
import type { MenuAction } from '../ui/ActionMenu';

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
  onAction?: (action: FolderTreeAction, node: FileTreeNode) => void;
  selectedEntries?: ReadonlySet<string>;
  onEntryClick?: (node: FileTreeNode, event: MouseEvent) => void;
}

export function FileTreeItem({ node, selectedPath, onSelect, isRoot = false, onExpand, loadingPaths = [], expandedPaths, onToggleBranch, onAction, selectedEntries, onEntryClick }: FileTreeItemProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Ngôn ngữ giao diện dùng chung ===
  const t = useTranslation();
  const menu = useRef<HTMLDivElement>(null);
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
  function handleSelect(event: MouseEvent) {
    onEntryClick?.(node, event);
    if (!event.defaultPrevented) onSelect(node.path);
  }
  function openActions(event: MouseEvent | KeyboardEvent) {
    if (!onAction) return;
    event.preventDefault();
    menu.current?.querySelector<HTMLButtonElement>('button')?.click();
  }
  function handleKeys(event: KeyboardEvent) {
    if (!onAction || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey)) {
      openActions(event);
    } else if (!isRoot && (event.key === 'F2' || event.key === 'Delete')) {
      event.preventDefault();
      onAction(event.key === 'F2' ? 'rename' : 'trash', node);
    }
  }

  const actions: MenuAction[] = node.kind === 'directory' ? [
    { label: t('New file'), icon: 'file', onClick: () => onAction?.('create-file', node) },
    { label: t('New folder'), icon: 'folder-plus', onClick: () => onAction?.('create-folder', node) },
  ] : [{ label: t('Edit'), icon: 'edit', onClick: () => onAction?.('edit', node) }];
  if (!isRoot) actions.push(
    { label: t('Rename'), icon: 'edit', shortcut: 'F2', onClick: () => onAction?.('rename', node) },
    { label: t('Move to Trash'), icon: 'trash', shortcut: 'Delete', danger: true, onClick: () => onAction?.('trash', node) },
  );
  const controls = onAction && <div ref={menu} className="file-tree-actions">
    <ActionMenu label={t(node.kind === 'file' ? 'File actions' : 'Folder actions')} actions={actions} />
  </div>;
  const shortcuts = onAction && !isRoot ? 'F2 Delete' : undefined;
  const entryPath = onAction && !isRoot ? node.path : undefined;
  const marked = !!entryPath && selectedEntries?.has(entryPath);

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Nhánh file trước; thư mục dùng disclosure gốc hỗ trợ bàn phím ===
  if (node.kind === 'file') {
    return <li className={onAction ? 'file-tree-item-managed' : undefined}>
      <button className={`file-tree-file${isSelected ? ' is-active' : ''}`} type="button" onClick={handleSelect}
        onContextMenu={openActions} onKeyDown={handleKeys} aria-keyshortcuts={shortcuts} data-tree-entry={entryPath} data-tree-selected={marked || undefined}
        data-tooltip={node.path} aria-current={isSelected ? 'true' : undefined}><Icon name={fileIcon} className={iconClass} /><span>{node.name}</span></button>
      {controls}
    </li>;
  }
  return (
    <li className={onAction ? 'file-tree-item-managed' : undefined}>
      <details className="file-tree-directory" open={isExpanded} onToggle={handleExpand}>
        <summary data-tooltip={node.path} onClick={event => { if (!isRoot) onEntryClick?.(node, event); }}
          onContextMenu={openActions} onKeyDown={handleKeys} aria-keyshortcuts={shortcuts} data-tree-entry={entryPath} data-tree-selected={marked || undefined}>
          <Icon name="chevron" className="file-tree-chevron" />
          <Icon name="folder" className="file-tree-folder-closed" />
          <Icon name="folder-open" className="file-tree-folder-open" />
          <span>{node.name}</span>
          {node.unreadable && <span className="file-tree-unreadable">{t("Unreadable")}</span>}
        </summary>
        <ul className="file-tree-children">
          {loadingPaths.includes(node.path) && <li role="status">{t("Loading…")}</li>}
          {(expandedPaths === undefined || isExpanded) && node.children.map((child) => <FileTreeItem key={child.path} node={child} selectedPath={selectedPath} onSelect={onSelect} onExpand={onExpand} loadingPaths={loadingPaths} expandedPaths={expandedPaths} onToggleBranch={onToggleBranch} onAction={onAction} selectedEntries={selectedEntries} onEntryClick={onEntryClick} />)}
        </ul>
      </details>
      {controls}
    </li>
  );
}
