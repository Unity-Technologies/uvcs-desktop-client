import type { ContentSource } from '@shared/domain/content';
import { loadedPathOf, type PendingChange } from '@shared/domain/pendingChanges';
import { categoryOf } from './changeCategories';

/**
 * What to compare to show a pending change: the loaded revision, where the workspace's tree holds it (`loadedPathOf`),
 * against the file on disk.
 */
export function changeDiffSources(change: PendingChange): { original: ContentSource; modified: ContentSource } {
  const onDisk: ContentSource = { kind: 'workspaceFile', path: change.path };
  const loadedPath = loadedPathOf(change);
  const loaded: ContentSource = { kind: 'workspaceBase', path: loadedPath, ...(loadedPath !== change.path && { of: change.path }) };

  switch (categoryOf(change)) {
    case 'added':
    case 'private':
    case 'ignored':
    case 'cloaked':
      return { original: { kind: 'empty' }, modified: onDisk };
    case 'deleted':
      return { original: loaded, modified: { kind: 'empty' } };
    default:
      return { original: loaded, modified: onDisk };
  }
}
