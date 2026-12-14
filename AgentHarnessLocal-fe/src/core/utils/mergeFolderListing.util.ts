import type { DirectoryEntry } from '../../config/folder.config';

export function mergeFolderListing(entries: DirectoryEntry[], parent: string, children: DirectoryEntry[], listingVersion?: string): DirectoryEntry[] {
  const prefix = parent ? `${parent}/` : '';
  const directories = new Set(children.filter(entry => entry.kind === 'directory').map(entry => entry.relativePath));
  const previous = new Map(entries.map(entry => [entry.relativePath, entry]));
  const retained = entries.flatMap(entry => {
    const path = entry.relativePath;
    if (path === parent) return [{ ...entry, loaded: true, unreadable: false, ...(listingVersion ? {listingVersion} : {}) }];
    if (!path.startsWith(prefix)) return [entry];
    const separator = path.indexOf('/', prefix.length);
    return separator >= 0 && directories.has(path.slice(0, separator)) ? [entry] : [];
  });

  return [...retained, ...children.map(entry => {
    const existing = previous.get(entry.relativePath);
    return entry.kind === 'directory' && existing?.kind === 'directory' && existing.loaded
      ? { ...entry, loaded: true, ...(existing.unreadable ? { unreadable: true } : {}), ...(existing.listingVersion ? {listingVersion: existing.listingVersion} : {}) }
      : entry;
  })];
}
