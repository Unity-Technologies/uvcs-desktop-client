// What a search of the pending changes' files reads (docs/features/find-in-files.md "In Changes"), decided before any
// `cm` command from what `cm status` already told of each change: the version after is the file on the workspace's
// disk, the version before the revision the workspace loaded, where the file had one.

import { loadedPathOf, type ChangeKind, type PendingChange } from '@shared/domain/pendingChanges';
import { hasFileType, type SearchedVersion } from './searchPlan';

/** Where a pending change's version is read from. */
export type PendingVersionRead =
  /** The file on the workspace's disk, at the change's path, as it is when its batch is read. */
  | { kind: 'disk' }
  /** The revision the workspace loaded where its tree holds the file (`WorkspaceCopies.loadedRevisions`). */
  | { kind: 'loaded'; treePath: string }
  /**
   * The revision loaded of a file removed with `cm rm`, which the workspace's tree no longer holds
   * (`removedItemSpecs`).
   */
  | { kind: 'removed' };

/** One version of a pending change a search reads. */
export interface PendingSearchedVersion extends SearchedVersion {
  read: PendingVersionRead;
}

/** Changes with no version before: nothing of them was ever loaded. */
const NEW_KINDS: ReadonlySet<ChangeKind> = new Set(['added', 'copied', 'private', 'ignored', 'cloaked']);
/** Changes that leave the file's content as it was loaded: a move, a checkout with no edits (`isUnchangedCheckout`). */
const SAME_CONTENT_KINDS: ReadonlySet<ChangeKind> = new Set(['moved', 'checkedOut']);

/**
 * The versions a search of `changes` reads, in the changes' order, the version before first. Only files (`cm status`
 * tells folders apart, the disk links: `DiskDetails`); whether one holds text is known once read (`textUnknown`). A
 * new file (added, private) is read after alone and a deleted one before alone, every line in that one version
 * (`onlyVersion`). A file whose two versions are one (a checkout with no edits, a move alone) is read once, from the
 * disk, its lines in both (`bothSides`). Any other is read in both versions: before, the revision loaded where the
 * workspace's tree holds it (a file moved on disk, at its old path; moved with `cm mv`, at its new one).
 * A deleted file whose path another change has (`pathTaken`) is not read: results are named by path, and a path is the
 * item now there.
 */
export function pendingChangesSearchPlan(changes: readonly PendingChange[], fileTypes: readonly string[]): PendingSearchedVersion[] {
  const pathsOfItems = new Set(changes.filter((change) => !change.pathTaken).map((change) => change.path));
  const searched = (change: PendingChange): boolean => !(change.pathTaken && pathsOfItems.has(change.path));
  return changes.filter((change) => change.itemType === 'file' && searched(change) && hasFileType(change.path, fileTypes)).flatMap(versionsOf);
}

function versionsOf(change: PendingChange): PendingSearchedVersion[] {
  const version = (side: PendingSearchedVersion['side'], read: PendingVersionRead, told: Pick<SearchedVersion, 'onlyVersion' | 'bothSides'> = {}): PendingSearchedVersion => ({
    path: change.path,
    side,
    read,
    ...told,
    textUnknown: true,
  });
  const { kinds } = change;
  if (kinds.some((kind) => NEW_KINDS.has(kind))) return [version('after', { kind: 'disk' }, { onlyVersion: true })];
  if (kinds.includes('deleted')) return [version('before', { kind: 'removed' }, { onlyVersion: true })];
  if (kinds.includes('locallyDeleted')) return [version('before', { kind: 'loaded', treePath: change.path }, { onlyVersion: true })];
  if (kinds.length > 0 && kinds.every((kind) => SAME_CONTENT_KINDS.has(kind))) return [version('after', { kind: 'disk' }, { bothSides: true })];
  return [version('before', { kind: 'loaded', treePath: loadedPathOf(change) }), version('after', { kind: 'disk' })];
}
