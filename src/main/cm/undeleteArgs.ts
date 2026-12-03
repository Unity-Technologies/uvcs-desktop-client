import type { DeletedItemRestore } from '@shared/domain/explorer';
import { workspaceFileOf } from '../files/workspacePaths';

/**
 * `cm undelete` of one deleted item: its last revision written back at `restore.path` (a folder with everything it
 * held then) and recorded as copied, a pending change. `cm` takes one item a command.
 *
 * The revision goes by its bare id, against the rule that a revision always names its repository (`spec.revision`):
 * `cm undelete` refuses every spec that names one ("revid:18@game@local and /ws/a.cs must be on the same repository
 * to perform the operation", even when it is the workspace's), and looks the bare id up in the repository of the
 * restore path. So only an item of the workspace's own repository is restored, never one under an xlink, and only
 * outside xlinks: restored to a path under one, the id would be looked up in the xlinked repository (not checked:
 * docs/features/diff.md "Restoring deleted items").
 *
 * A deletion listed alone (`ItemDeletion`) goes as its item in the parent of the changeset that deleted it
 * (`parentOf`): the deleting changeset itself holds no revision of it ("The selected changeset doesn't contain a
 * revision for the item").
 */
export function undeleteArgs(
  workspacePath: string,
  restore: DeletedItemRestore,
  parentOf: ReadonlyMap<number, number> = new Map(),
  platform: NodeJS.Platform = process.platform,
): string[] {
  return ['undelete', undeleteSpec(restore, parentOf), workspaceFileOf(workspacePath, restore.path, platform)];
}

function undeleteSpec({ revision }: DeletedItemRestore, parentOf: ReadonlyMap<number, number>): string {
  if ('revisionId' in revision) return `revid:${revision.revisionId}`;
  const parent = parentOf.get(revision.deletedIn);
  if (parent === undefined || parent < 0) throw new Error(`The changeset before cs:${revision.deletedIn} wasn't read.`);
  return `itemid:${revision.itemId}#cs:${parent}`;
}

/** The changesets whose parents the restores need (`ItemDeletion`s'), each once. */
export function deletingChangesetsOf(restores: readonly DeletedItemRestore[]): number[] {
  return [...new Set(restores.flatMap(({ revision }) => ('deletedIn' in revision ? [revision.deletedIn] : [])))];
}
