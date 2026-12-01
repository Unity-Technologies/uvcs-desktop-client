import type { TreeItem } from '@shared/domain/explorer';
import type { PendingChange } from '@shared/domain/pendingChanges';
import { parentOf } from '../../lib/paths';

/** A file or folder moved or renamed on disk, outside the app. */
export interface LocalMove {
  path: string;
  oldPath: string;
}

export function localMovesOf(changes: readonly PendingChange[]): LocalMove[] {
  return changes.flatMap((change) =>
    change.kinds.includes('locallyMoved') && change.oldPath !== undefined ? [{ path: change.path, oldPath: change.oldPath }] : [],
  );
}

/**
 * The listings as Files shows them. `cm ls` still lists an item moved on disk at its old path, and lists it as private
 * at its new one; Files shows it once, at its new path, with the revision it was loaded from. Inside a folder renamed
 * on disk, every item is shown so. An item whose old folder isn't listed yet stays private until it is.
 */
export function withLocalMoves(listings: ReadonlyMap<string, TreeItem[]>, moves: readonly LocalMove[]): ReadonlyMap<string, TreeItem[]> {
  if (moves.length === 0) return listings;
  const oldPaths = new Set(moves.map((move) => move.oldPath));
  const shown = new Map<string, TreeItem[]>();
  for (const [directory, items] of listings) {
    const replaced = items.flatMap((item) => (oldPaths.has(item.path) ? [] : [loadedItem(item, listings, moves) ?? item]));
    const changed = replaced.length !== items.length || replaced.some((item, index) => item !== items[index]);
    shown.set(directory, changed ? replaced : items);
  }
  return shown;
}

/** The folders whose listing holds the revisions of what the listed folders hold moved on disk, not listed yet. */
export function directoriesHoldingMoved(moves: readonly LocalMove[], listed: readonly string[]): string[] {
  const needed = new Set<string>();
  for (const directory of listed) {
    for (const move of moves) {
      if (parentOf(move.path) === directory) needed.add(parentOf(move.oldPath));
      const inside = pathBefore(directory, move);
      if (inside !== undefined) needed.add(inside);
    }
  }
  for (const directory of listed) needed.delete(directory);
  return [...needed];
}

function loadedItem(item: TreeItem, listings: ReadonlyMap<string, TreeItem[]>, moves: readonly LocalMove[]): TreeItem | undefined {
  if (!item.isPrivate) return undefined;
  const loadedPath = innermostPathBefore(item.path, moves);
  if (loadedPath === undefined) return undefined;
  const revision = listings.get(parentOf(loadedPath))?.find((listed) => listed.path === loadedPath);
  return revision && { ...revision, path: item.path, name: item.name, size: item.size, date: item.date, loadedPath };
}

/** Where the workspace's tree holds a path, by the innermost move holding it. */
function innermostPathBefore(path: string, moves: readonly LocalMove[]): string | undefined {
  let innermost: LocalMove | undefined;
  for (const move of moves) {
    if (pathBefore(path, move) !== undefined && (!innermost || move.path.length > innermost.path.length)) innermost = move;
  }
  return innermost && pathBefore(path, innermost);
}

/** A path at or under a move's new path, at its old one instead. */
function pathBefore(path: string, move: LocalMove): string | undefined {
  if (path === move.path) return move.oldPath;
  return path.startsWith(`${move.path}/`) ? move.oldPath + path.slice(move.path.length) : undefined;
}
