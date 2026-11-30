import type { TreeItem } from '@shared/domain/explorer';
import type { ItemStatus } from './itemStatus';

export const STATUS_COLUMN_ID = 'status';

/** The tree's columns: a repository's tree, where nothing is pending, has no Status column. */
export function fileTreeColumnsShown<C extends { id: string }>(columns: readonly C[], hasPendingStatus: boolean): C[] {
  return columns.filter((column) => hasPendingStatus || column.id !== STATUS_COLUMN_ID);
}

/**
 * What the Files tree's columns show for an item, and filter it by. An item with no pending change is Unchanged: its
 * cell stays empty, so the few that changed stand out, but its filter still offers it.
 */
export function itemStatusWords(item: Pick<TreeItem, 'isPrivate'>, status: ItemStatus | null): string {
  return status?.label ?? (item.isPrivate ? 'Private' : 'Unchanged');
}

/** An item's type, as a file manager names it: a file by its extension ("PNG file"), else what it is. */
export function itemTypeName(item: Pick<TreeItem, 'name' | 'itemType' | 'xlink'>): string {
  if (item.xlink || item.itemType === 'xlink') return 'Xlink';
  if (item.itemType === 'directory') return 'Folder';
  if (item.itemType === 'symlink') return 'Symbolic link';
  const dot = item.name.lastIndexOf('.');
  const extension = dot === -1 || dot === item.name.length - 1 ? '' : item.name.slice(dot + 1);
  return extension ? `${extension.toUpperCase()} file` : 'File';
}

/** A file's size: on disk for a changed one (`ItemStatus.onDisk`), else its revision's. Folders and links have none. */
export function itemSize(item: Pick<TreeItem, 'itemType' | 'size'>, status: ItemStatus | null): number | null {
  if (item.itemType !== 'file' && item.itemType !== 'binaryFile') return null;
  return status?.onDisk?.size ?? item.size;
}

/** When a file last changed: on disk for a changed one, else its revision's date. */
export function itemDate(item: Pick<TreeItem, 'date'>, status: ItemStatus | null): string | undefined {
  return status?.onDisk?.date || item.date || undefined;
}

/** The changeset its revision was made in, or the shelve; a private item has neither. */
export function itemChangeset(item: Pick<TreeItem, 'isPrivate' | 'changeset' | 'shelveId'>): string | null {
  if (item.isPrivate) return null;
  if (item.changeset !== null) return String(item.changeset);
  return item.shelveId === undefined ? null : `Shelve ${item.shelveId}`;
}

/** The branch its revision was made on; none for a private item, or a shelve's revision. */
export function itemBranch(item: Pick<TreeItem, 'isPrivate' | 'branch'>): string | null {
  return item.isPrivate || !item.branch ? null : item.branch;
}

/** Who made its revision; none for a private item. */
export function itemCreator(item: Pick<TreeItem, 'isPrivate' | 'owner'>): string | undefined {
  return item.isPrivate || !item.owner ? undefined : item.owner;
}
