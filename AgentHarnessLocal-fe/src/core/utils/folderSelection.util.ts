import type { FileTreeDirectory, FileTreeNode } from '../../config/folder.config';

// The root represents the open workspace itself and is never selected for deletion.
export function visibleFolderEntries(root: FileTreeDirectory | null, expanded: ReadonlySet<string>): FileTreeNode[] {
  const visible: FileTreeNode[] = [];
  function visit(directory: FileTreeDirectory) {
    for (const child of directory.children) {
      visible.push(child);
      if (child.kind === 'directory' && expanded.has(child.path)) visit(child);
    }
  }
  if (root) visit(root);
  return visible;
}

export function topLevelEntries(entries: FileTreeNode[]): FileTreeNode[] {
  const directories = new Set(entries.filter(entry => entry.kind === 'directory').map(entry => entry.path));
  return entries.filter(entry => {
    let parent = entry.path;
    while (parent.includes('/')) {
      parent = parent.slice(0, parent.lastIndexOf('/'));
      if (directories.has(parent)) return false;
    }
    return true;
  });
}
