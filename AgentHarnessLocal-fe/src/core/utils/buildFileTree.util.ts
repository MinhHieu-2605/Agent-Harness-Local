// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Chỉ dùng kiểu dữ liệu tĩnh, không thao tác DOM ===
import { UI_LOCALE } from '../../config/ui.config';
import type { DirectorySelection, FileTreeDirectory, FileTreeNode } from '../../config/folder.config';

// === [TẦNG 9 - HÀM TIỆN ÍCH THUẦN TÚY]: Sắp thư mục trước file, tên theo thứ tự tự nhiên ===
function compareNodes(left: FileTreeNode, right: FileTreeNode) {
  if (left.kind !== right.kind) return left.kind === 'directory' ? -1 : 1;
  return left.name.localeCompare(right.name, UI_LOCALE, { numeric: true, sensitivity: 'base' });
}

// Dựng cây từ đường dẫn tương đối; Map tránh trùng nhánh và tên đụng prototype.
export function buildFileTree(selection: DirectorySelection): FileTreeDirectory {
  const root: FileTreeDirectory = { kind: 'directory', name: selection.name, path: selection.name, children: [] };
  const nodes = new Map<string, FileTreeNode>([[root.path, root]]);
  for (const entry of selection.entries) {
    const segments = entry.relativePath.split('/').filter(Boolean);
    let parent = root;
    for (const [index, name] of segments.entries()) {
      const path = `${parent.path}/${name}`;
      const kind = index === segments.length - 1 ? entry.kind : 'directory';
      let node = nodes.get(path);
      if (!node) {
        node = kind === 'directory' ? { kind, name, path, children: [] } : { kind, name, path };
        parent.children.push(node);
        nodes.set(path, node);
      }
      if (node.kind === 'directory') {
        if (index === segments.length - 1) { if (entry.unreadable) node.unreadable = true; if (entry.loaded !== undefined) node.loaded = entry.loaded; }
        parent = node;
      }
    }
  }
  for (const node of nodes.values()) {
    if (node.kind === 'directory') node.children.sort(compareNodes);
  }
  return root;
}

// webkitdirectory trả đường dẫn gồm tên gốc; chỉ bỏ tên gốc khi chuyển thành entries.
export function directorySelectionFromFiles(files: readonly (Pick<File, 'webkitRelativePath'> & Partial<File>)[]): DirectorySelection | null {
  const firstPath = files[0]?.webkitRelativePath;
  if (!firstPath) return null;
  const name = firstPath.split('/')[0];
  const entries = files.map((file) => ({ relativePath: file.webkitRelativePath.slice(name.length + 1), kind: 'file' as const }));
  const fileSources: Record<string, File> = Object.create(null);
  for (const file of files) {
    if (typeof file.arrayBuffer === 'function') fileSources[file.webkitRelativePath.slice(name.length + 1)] = file as File;
  }
  return Object.keys(fileSources).length ? { name, entries, fileSources } : { name, entries };
}
