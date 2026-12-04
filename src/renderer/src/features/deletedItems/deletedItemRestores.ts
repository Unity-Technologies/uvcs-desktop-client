import type { DeletedItem } from '@shared/domain/deletedItem';
import type { DeletedItemRestore } from '@shared/domain/explorer';
import { pairUnityMetas, withMetas, type MetaPairs } from '../../lib/unityMetaPairs';
import { pluralize } from '../../lib/text';

/**
 * The rows to show: a Unity `.meta` deleted by the same changeset as its asset joins the asset's row
 * (`pairUnityMetas`), and comes back with it.
 */
export function deletedItemPairs(items: readonly DeletedItem[]): MetaPairs<DeletedItem> {
  return pairUnityMetas(items, (item) => item.path, (item) => String(item.changesetId));
}

/**
 * What restoring the selected deletions brings back, each where it was, with the `.meta` each row stands for too. A
 * path deleted more than once (again after it came back, or by a merge of its deletion) comes back once, as its
 * newest deletion left it: two restores to one place would refuse the second.
 */
export function deletedItemRestores(selected: readonly DeletedItem[], metaOf: (item: DeletedItem) => DeletedItem | undefined): DeletedItemRestore[] {
  const newestByPath = new Map<string, DeletedItem>();
  for (const item of withMetas(selected, metaOf)) {
    const kept = newestByPath.get(item.path);
    if (!kept || item.changesetId > kept.changesetId) newestByPath.set(item.path, item);
  }
  return [...newestByPath.values()].map(restoreOf);
}

/** "Restore", "Restore with its .meta" or "Restore 3 items": what the selected rows bring back. */
export function restoreLabel(selected: readonly DeletedItem[], restores: readonly DeletedItemRestore[]): string {
  if (selected.length === 0) return 'Restore';
  if (selected.length === 1) return restores.length > 1 ? 'Restore with its .meta' : 'Restore';
  return `Restore ${pluralize(restores.length, 'item')}`;
}

/** What opening a row (Enter, a double-click) restores: the selection it belongs to, or the row alone. */
export function activatedRestores(
  row: DeletedItem,
  selected: readonly DeletedItem[],
  metaOf: (item: DeletedItem) => DeletedItem | undefined,
): DeletedItemRestore[] {
  return deletedItemRestores(selected.includes(row) ? selected : [row], metaOf);
}

/** A deletion brought back from the changeset before the one that deleted it (`ItemDeletion`). */
function restoreOf(item: DeletedItem): DeletedItemRestore {
  return { revision: { itemId: item.itemId, deletedIn: item.changesetId, repository: item.repository }, path: item.path };
}
