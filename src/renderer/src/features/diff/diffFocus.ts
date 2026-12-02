import type { DiffEntry } from '@shared/domain/diff';
import { assetOfMeta, type MetaPairs } from '../../lib/unityMetaPairs';
import { diffEntryKey, entryWithPath } from './diffEntryKey';

/**
 * The file a diff opens on: the one asked for, found by its path or, for a move, by the path it had before;
 * the first file when it isn't in the list (or none was asked for).
 */
export function entryToFocus(entries: readonly DiffEntry[], focusPath?: string): DiffEntry | undefined {
  if (focusPath === undefined) return entries[0];
  return entryAt(entries, focusPath) ?? entries[0];
}

/**
 * The entry of a file by its row's key (`diffEntryKey`), its path or the path it moved from; none when the diff
 * doesn't hold it. A path replaced (`DiffEntry.replaced`) is the item now at it, the added one, unless the key is the
 * deleted item's own.
 */
export function entryAt(entries: readonly DiffEntry[], path: string): DiffEntry | undefined {
  return entries.find((entry) => diffEntryKey(entry) === path) ?? entryWithPath(entries, path) ?? entries.find((entry) => entry.oldPath === path);
}

/** The row a diff opens on, and the asset whose `.meta` it shows instead (`diffedItem`), if any. */
export interface PairedFocus {
  entry: DiffEntry | undefined;
  metaShownFor: string | null;
}

/**
 * The row a diff whose Unity `.meta`s joined their assets (`pairDiffMetas`) opens on: a `.meta` that joined its asset
 * opens on the asset's row, showing the meta; anything else as `entryToFocus` finds it. With nothing asked for, it
 * opens on the first file: a Unity folder added with its meta keeps its row (`listedEntries`), and a folder's diff
 * says little.
 */
export function pairedFocus(pairs: MetaPairs<DiffEntry>, focusPath?: string): PairedFocus {
  const found = focusPath === undefined ? null : pairedEntryAt(pairs, focusPath);
  return found ?? { entry: firstFileRow(pairs.shown), metaShownFor: null };
}

/** The first row that isn't a folder, or the first row when all are. */
function firstFileRow(rows: readonly DiffEntry[]): DiffEntry | undefined {
  return rows.find((row) => row.itemType !== 'directory') ?? rows[0];
}

/**
 * The row of a file asked for in a diff whose `.meta`s joined their assets: a `.meta` that joined its asset is on the
 * asset's row, shown in its place; any other file on its own (`entryAt`); none when the diff hasn't the file. What a
 * place asking for a file again (a review going to a comment, `DiffFocusRequest`) selects.
 */
export function pairedEntryAt(pairs: MetaPairs<DiffEntry>, path: string): (PairedFocus & { entry: DiffEntry }) | null {
  const assetPath = assetOfMeta(path);
  const asset = assetPath === null ? undefined : pairs.shown.find((entry) => entry.path === assetPath && pairs.metaOf(entry)?.path === path);
  if (asset) return { entry: asset, metaShownFor: asset.path };
  const entry = entryAt(pairs.shown, path);
  return entry ? { entry, metaShownFor: null } : null;
}
