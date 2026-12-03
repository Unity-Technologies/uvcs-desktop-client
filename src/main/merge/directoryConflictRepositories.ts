import { directoryConflictIdentity } from '@shared/domain/directoryConflictIdentity';
import type { ConflictSide, DirectoryConflict } from '@shared/domain/merge';
import { layoutReader, type ReadRecord } from '../cm/formatRecords';
import { TREE_ITEMS, type ListedTreeItem } from '../cm/treeItems';

// `cm merge` never names the repository a directory conflict is in. An item under a writable xlink is in the xlinked
// one, and deciding it changes that repository. The folder holding the item names it: `cm ls <folder>` lists the
// folder itself as a `.` entry with its `{repspec}`, which for an xlink in conflict is the repository holding the
// xlink, not the one it points to.

/** A record of the conflicts' listing: an item, or a folder listed for its directory conflicts (its `.` entry). */
export type ConflictListing = { kind: 'item'; item: ListedTreeItem } | { kind: 'folder'; path: string; repository: string };

/** Reads a record of `cm ls --format=TREE_ITEM_FORMAT`, keeping the listed folders' own `.` entries. */
export const readConflictListing: ReadRecord<ConflictListing> = layoutReader({
  fields: TREE_ITEMS.fields,
  read: (value): ConflictListing => {
    const item = TREE_ITEMS.read(value);
    return item ? { kind: 'item', item } : { kind: 'folder', path: value('wkpath').replace(/\\/g, '/'), repository: value('repspec').replace(/^rep:/, '') };
  },
});

/** The folder holding the item in conflict, as the destination has it: `/` for an item at the root. */
export function conflictFolderOf(conflict: DirectoryConflict): string {
  const path = conflict.destination.path;
  const slash = path.lastIndexOf('/');
  return slash <= 0 ? '/' : path.slice(0, slash);
}

/**
 * The directory conflicts with their repositories: as known before a directory decision (`known`, by
 * `directoryConflictIdentity`), else from their folder's listing (`folders`: each folder's repository, by its path).
 * A known xlink conflict also keeps the changesets it pointed to, which `cm` names by their GUIDs once a decision is
 * applied (`XlinkConflictTarget`).
 */
export function withDirectoryRepositories(
  conflicts: readonly DirectoryConflict[],
  folders: ReadonlyMap<string, string>,
  known: ReadonlyMap<string, DirectoryConflict>,
): DirectoryConflict[] {
  return conflicts.map((conflict) => {
    const before = known.get(directoryConflictIdentity(conflict));
    if (before) {
      return {
        ...conflict,
        source: withKnownChangeset(conflict.source, before.source),
        destination: withKnownChangeset(conflict.destination, before.destination),
        ...(before.repository && { repository: before.repository }),
      };
    }
    const repository = folders.get(conflictFolderOf(conflict));
    return repository ? { ...conflict, repository } : conflict;
  });
}

function withKnownChangeset(side: ConflictSide, before: ConflictSide): ConflictSide {
  if (!side.xlink || side.xlink.changeset !== undefined || before.xlink?.changeset === undefined) return side;
  return { ...side, xlink: { ...side.xlink, changeset: before.xlink.changeset } };
}
