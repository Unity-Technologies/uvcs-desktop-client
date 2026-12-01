import type { PartialIncomingItem, UpdateConflict } from '@shared/domain/incoming';

/**
 * The items of a partial workspace that updating can merge: files changed here and on the branch, which stay where
 * they are. Their base is the revision the workspace loaded; one the branch moved or removed keeps its local version.
 * None before the workspace's repository is known. The listing doesn't say which are binaries: the conflict panel tells
 * them by their bytes.
 */
export function partialUpdateConflicts(items: readonly PartialIncomingItem[], repository: string | undefined): UpdateConflict[] {
  if (!repository) return [];
  return items.flatMap((item) =>
    item.conflict && item.kind === 'changed' && !item.isDirectory && item.loadedRevisionId !== null && item.headRevisionId !== null
      ? [{ path: item.path, isBinary: false, baseRevisionId: item.loadedRevisionId, incomingRevisionId: item.headRevisionId, repository: item.repository ?? repository }]
      : [],
  );
}
