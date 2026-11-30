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

/**
 * Whether a change edited back to its loaded revision offers to undo its checkout too: a checkout whose loaded revision
 * is at its own path. A checkout moved on disk (`locallyMoved`) offers nothing: undoing it would bring the file back at
 * its old path, beside the moved one.
 */
export function offersUndoCheckout(change: PendingChange): boolean {
  return change.kinds.includes('checkedOut') && loadedPathOf(change) === change.path;
}
