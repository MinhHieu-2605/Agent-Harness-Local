// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Cửa sổ cây nhận dữ liệu và trạng thái từ layout ===
import { useMotionPresence } from '../../effects/useMotionPresence.effect';
import { useTranslation } from '../../effects/useTranslation.effect';
import { useMemo, useRef, useState } from 'react';
import type { MouseEvent, ReactNode } from 'react';
import type { DirectorySelection, FileTreeDirectory, FileTreeNode, FolderClipboard, FolderClipboardEntry, FolderClipboardMode, FolderTransferResult, FolderTreeAction, WorkspaceEntryOperation } from '../../config/folder.config';
import { Icon } from '../ui/Icon';
import { EditValueDialog } from '../ui/EditValueDialog';
import { ConfirmDeleteDialog } from '../ui/ConfirmDeleteDialog';
import { FileTreeItem } from './FileTreeItem';
import { FolderPicker } from './FolderPicker';
import { FolderPasteConflictDialog } from './FolderPasteConflictDialog';
import { topLevelEntries, visibleFolderEntries } from '../../core/utils/folderSelection.util';
import { useFolderSelectionKeys } from '../../effects/useFolderSelectionKeys.effect';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Không đọc API hoặc state nghiệp vụ trong cửa sổ ===
interface FolderWindowProps {
  resizeHandle?: ReactNode;
  navigation?: ReactNode;
  showHeadingIcon?: boolean;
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
  onRetry?: () => void;
  onOpenFolder?: (selection: DirectorySelection) => void;
  onError: (message: string) => void;
  onClose: () => void;
  onMutation?: (path: string, entry: WorkspaceEntryOperation) => Promise<void>;
  onEditFile?: (path: string) => void;
  onValidateTrash?: (paths: string[]) => void;
  clipboard?: FolderClipboard | null;
  onCopyEntries?: (mode: FolderClipboardMode, nodes: FileTreeNode[]) => void;
  onPasteEntry?: (mode: FolderClipboardMode, source: FolderClipboardEntry, destination: string, keepBoth: boolean) => Promise<FolderTransferResult>;
}

export function FolderWindow({ onExpand, loading, loadingPaths, expandedPaths, onToggleBranch, treeKey, resizeHandle, navigation, showHeadingIcon = true, root, projectTitle, selectedPath, isOpen, error, onSelectPath, onOpenFolder, onRefresh, onRetry, onError, onClose, onMutation, onEditFile, onValidateTrash, clipboard, onCopyEntries, onPasteEntry }: FolderWindowProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Ngôn ngữ giao diện dùng chung ===
  const t = useTranslation();
  const presence=useMotionPresence<HTMLElement>(isOpen,'right');
  const [pending, setPending] = useState<{ action: WorkspaceEntryOperation['operation']; nodes: FileTreeNode[] } | null>(null);
  const [selection, setSelection] = useState<ReadonlySet<string>>(() => new Set());
  const anchor = useRef<string | null>(null);
  const [mutationError, setMutationError] = useState('');
  const [saving, setSaving] = useState(false);
  const [pasteConflict, setPasteConflict] = useState<{ name: string; destination: string; clipboard: FolderClipboard } | null>(null);
  const [pasteError, setPasteError] = useState('');
  const busy = useRef(false);
  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Không tạo tên hoặc dữ liệu mẫu ===
  const title = projectTitle ?? root?.name ?? t("Folder");
  const visible = useMemo(() => visibleFolderEntries(root, expandedPaths ?? new Set()), [root, expandedPaths]);
  const selected = visible.filter(node => selection.has(node.path));
  const { scroll, pointerInside } = useFolderSelectionKeys(isOpen && !!root,
    () => { if (onMutation) setSelection(new Set(visible.map(node => node.path))); },
    () => {
      if (!onMutation || !selected.length || busy.current) return false;
      setMutationError('');
      setPending({ action: 'trash', nodes: topLevelEntries(selected) });
      return true;
    },
    () => {
      if (!selected.length) return false;
      setSelection(new Set());
      anchor.current = null;
      return true;
    },
    handleClipboardKey,
  );

  async function paste(destination: string, batch: FolderClipboard, keepBoth = false) {
    if (!onPasteEntry || busy.current || !batch.entries.length) return;
    busy.current = true;
    setPasteConflict(null);
    setPasteError('');
    try {
      for (const [index, entry] of batch.entries.entries()) {
        const result = await onPasteEntry(batch.mode, entry, destination, keepBoth && index === 0);
        if (result.status === 'conflict') {
          setPasteConflict({ name: result.name, destination, clipboard: { ...batch, entries: batch.entries.slice(index) } });
          break;
        }
      }
    } catch (cause) {
      setPasteError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      busy.current = false;
    }
  }

  function handleClipboardKey(key: string) {
    if (!root || !onCopyEntries || !onPasteEntry || busy.current || pasteConflict) return false;
    if (key === 'c' || key === 'x') {
      const active = visible.find(node => node.path === selectedPath);
      const targets = selected.length ? selected : active ? [active] : [];
      if (!targets.length) return false;
      onCopyEntries(key === 'c' ? 'copy' : 'cut', topLevelEntries(targets));
      setPasteError('');
      return true;
    }
    if (key !== 'v' || !clipboard?.entries.length) return false;
    const target = selected.length === 1 ? selected[0] : undefined;
    const destination = target?.kind === 'directory' ? target.path
      : target ? target.path.slice(0, target.path.lastIndexOf('/')) : root.path;
    void paste(destination, clipboard);
    return true;
  }

  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Chỉ thực hiện sau khi người dùng xác nhận ===
  function choose(action: FolderTreeAction, node: FileTreeNode) {
    if (busy.current) return;
    setMutationError('');
    if (action === 'edit') onEditFile?.(node.path);
    else setPending({
      action,
      nodes: action === 'trash' && selection.has(node.path) ? topLevelEntries(selected) : [node],
    });
  }

  function selectEntry(node: FileTreeNode, event: MouseEvent) {
    if (event.shiftKey || event.ctrlKey || event.metaKey) {
      event.preventDefault();
      if (event.shiftKey) {
        const start = visible.findIndex(entry => entry.path === (anchor.current ?? selectedPath));
        const end = visible.findIndex(entry => entry.path === node.path);
        const first = start < 0 ? end : start;
        setSelection(new Set(visible.slice(Math.min(first, end), Math.max(first, end) + 1).map(entry => entry.path)));
        anchor.current ??= node.path;
      } else {
        setSelection(current => {
          const next = new Set(current);
          if (next.has(node.path)) next.delete(node.path);
          else next.add(node.path);
          return next;
        });
        anchor.current = node.path;
      }
      return;
    }
    anchor.current = node.path;
    setSelection(new Set([node.path]));
  }

  async function apply(name = '') {
    if (!pending || !onMutation || busy.current) return;
    const {action, nodes} = pending;
    busy.current = true;
    setSaving(true);
    setMutationError('');
    try {
      if (action === 'trash') onValidateTrash?.(nodes.map(node => node.path));
      for (const [index, node] of nodes.entries()) {
        const directory = node.kind === 'directory';
        const entry: WorkspaceEntryOperation = action === 'trash' ? { operation: action, directory }
          : action === 'rename' ? { operation: action, directory, name } : { operation: action, name };
        await onMutation(node.path, entry);
        if (action === 'trash' || action === 'rename') {
          setSelection(current => new Set([...current].filter(path => path !== node.path && !path.startsWith(`${node.path}/`))));
        }
        if (action !== 'trash') continue;
        const remaining = nodes.slice(index + 1);
        if (remaining.length) setPending({ action, nodes: remaining });
      }
      setPending(null);
    }
    catch (cause) { setMutationError(cause instanceof Error ? cause.message : String(cause)); }
    finally { busy.current = false; setSaving(false); }
  }

  const pendingNode = pending?.nodes[0];
  const trashContainsFolder = pending?.nodes.some(node => node.kind === 'directory');
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Cửa sổ độc lập với danh sách phiên chat và route ===
  return (
    <aside ref={presence.ref} id="folder-window" className="folder-window" aria-label={t("Folder window")} hidden={!presence.visible} inert={!isOpen}>
      {resizeHandle}
      <header className="folder-window-heading">
        <h2 data-tooltip={title}>{showHeadingIcon && <Icon name="folder" />}<span>{title}</span></h2>
        <div className="folder-window-actions">
          {root && onMutation ? <>
            <button type="button" className="ui-icon-button" aria-label={t('New file')} data-tooltip={t('New file')} onClick={() => choose('create-file', root)}><Icon name="file" /></button>
            <button type="button" className="ui-icon-button" aria-label={t('New folder')} data-tooltip={t('New folder')} onClick={() => choose('create-folder', root)}><Icon name="folder-plus" /></button>
          </> : onOpenFolder && <FolderPicker onSelect={onOpenFolder} onError={onError} iconOnly />}
          {onRetry && error && !root && <button className="ui-icon-button" type="button" disabled={loading} onClick={onRetry}
            aria-label={t("Retry loading project")} data-tooltip={t("Retry loading project")}><Icon name="refresh" /></button>}
          {onRefresh && <button className="ui-icon-button" type="button" disabled={loading} onClick={onRefresh}
            aria-label={t("Refresh remote folder")} data-tooltip={t("Refresh remote folder")}><Icon name="refresh" /></button>}
          <button className="ui-icon-button" type="button" onClick={onClose} aria-label={t("Close folder window")} data-tooltip={t("Close folder window")}><Icon name="close" /></button>
        </div>
      </header>
      {navigation}
      {loading && <p className="folder-window-status" role="status">{t("Loading folder…")}</p>}
      {error && <p className="folder-window-error" role="alert">{t(error)}</p>}
      {pasteError && <p className="folder-window-error" role="alert">{t(pasteError)}</p>}
      <div className="file-tree-scroll" ref={scroll} tabIndex={root ? 0 : undefined}
        onPointerEnter={() => { pointerInside.current = true; }} onPointerLeave={() => { pointerInside.current = false; }}>
        {!root && !loading && !error && !pasteError && <div className="folder-empty-state">
          <Icon name="folder-open" />
          <p>{t("No folder open")}</p>
        </div>}
        {root && <ul className="file-tree-root" aria-label={t("File tree")}><FileTreeItem key={treeKey ?? root.path} node={root} isRoot selectedPath={selected.length ? null : selectedPath} onSelect={onSelectPath} onExpand={onExpand} loadingPaths={loadingPaths} expandedPaths={expandedPaths} onToggleBranch={onToggleBranch} onAction={onMutation ? choose : undefined} selectedEntries={selection} onEntryClick={onMutation ? selectEntry : undefined} /></ul>}
      </div>
      {pending?.action === 'trash' && pendingNode && <ConfirmDeleteDialog name={pendingNode.name} title="Move to Trash?"
        items={pending.nodes.length > 1 ? pending.nodes.map(node => node.path) : undefined}
        confirmLabel="Move to Trash" description={trashContainsFolder ? "This includes the contents of selected folders." : "You can restore it from the system Trash."}
        busy={saving} error={mutationError}
        onConfirm={() => void apply()} onClose={() => setPending(null)} />}
      {pending && pendingNode && pending.action !== 'trash' && <EditValueDialog
        title={pending.action === 'rename' ? 'Rename' : pending.action === 'create-file' ? 'New file' : 'New folder'}
        label="Name" initialValue={pending.action === 'rename' ? pendingNode.name : ''} maxLength={255}
        busy={saving} error={mutationError} confirmLabel={pending.action === 'rename' ? 'Save' : 'Create'}
        onConfirm={name => void apply(name)} onClose={() => setPending(null)} />}
      {pasteConflict && <FolderPasteConflictDialog name={pasteConflict.name} destination={pasteConflict.destination}
        onKeepBoth={() => void paste(pasteConflict.destination, pasteConflict.clipboard, true)}
        onSkip={() => {
          setPasteConflict(null);
          void paste(pasteConflict.destination, { ...pasteConflict.clipboard, entries: pasteConflict.clipboard.entries.slice(1) });
        }}
        onCancel={() => setPasteConflict(null)} />}
    </aside>
  );
}
