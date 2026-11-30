import type { ContentSource } from '@shared/domain/content';
import type { PendingChange } from '@shared/domain/pendingChanges';
import { categoryOf } from './changeCategories';

/**
 * What to compare to show a pending change: the loaded revision against the file on disk. The loaded revision is where
 * the workspace's tree holds the file: a file moved on disk (`locallyMoved`) at its old path, as `cm` hasn't moved it;
 * one moved with `cm mv` at its new one.
 */
export function changeDiffSources(change: PendingChange): { original: ContentSource; modified: ContentSource } {
  const onDisk: ContentSource = { kind: 'workspaceFile', path: change.path };
  const treePath = change.kinds.includes('locallyMoved') ? (change.oldPath ?? change.path) : change.path;
  const loaded: ContentSource = { kind: 'workspaceBase', path: treePath };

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
