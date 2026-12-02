import { changeIdOf, type ChangeKind, type PendingChange } from '@shared/domain/pendingChanges';
import { parentOf } from '../../lib/paths';
import { isCheckinCandidate, isPrivateItem } from './changeCategories';

/**
 * A folder's changes that a change inside it can't go in without: cm refuses it ("depend on others that need to be
 * included", "the change '/lib' must be selected too"). A checkout isn't one: cm takes it along.
 */
const NEEDED_BY_WHAT_IT_HOLDS: ReadonlySet<ChangeKind> = new Set(['private', 'added', 'moved', 'locallyMoved']);
const MOVED: ReadonlySet<ChangeKind> = new Set(['moved', 'locallyMoved']);
const DELETED: ReadonlySet<ChangeKind> = new Set(['deleted', 'locallyDeleted']);

/** The pending changes, looked up by path, by the path they were moved from, and by the folder holding them. */
export interface PendingIndex {
  /** The item at each path: not a deleted one whose path another item has (`deletedAt`). */
  byPath: ReadonlyMap<string, PendingChange>;
  byId: ReadonlyMap<string, PendingChange>;
  /** The deleted items whose path another item has (`pathTaken`). */
  deletedAt: ReadonlyMap<string, PendingChange>;
  /** Moves by the path they left. */
  movedFrom: ReadonlyMap<string, PendingChange[]>;
  /** What each folder with a change of its own (moved, added, private, deleted) holds, at any depth. */
  inside: ReadonlyMap<string, PendingChange[]>;
  /** The changes of a pending merge, which cm checks in only all at once. */
  merged: PendingChange[];
  /** The moves out of each deleted folder: from inside it to outside it. */
  movedOutOf: ReadonlyMap<string, PendingChange[]>;
}

export function indexPending(pending: PendingChange[]): PendingIndex {
  const byPath = new Map(pending.filter((change) => !change.pathTaken).map((change) => [change.path, change]));
  const deletedAt = new Map(pending.filter((change) => change.pathTaken).map((change) => [change.path, change]));
  const movedFrom = new Map<string, PendingChange[]>();
  const inside = new Map<string, PendingChange[]>();
  // The folders with a change of their own at or above each folder, worked out once per folder: a change costs one
  // lookup of its parent, however deep, and an append per such folder (at 500,000 changes, no list of parents each).
  const holdersAt = new Map<string, readonly string[]>([['', []]]);
  const holdersOf = (folder: string): readonly string[] => {
    const known = holdersAt.get(folder);
    if (known) return known;
    const above = holdersOf(parentOf(folder));
    const holder = byPath.get(folder);
    const holders = holder && isFolder(holder) && !isOnlyCheckedOut(holder) ? [...above, folder] : above;
    holdersAt.set(folder, holders);
    return holders;
  };
  const movedOutOf = new Map<string, PendingChange[]>();
  for (const change of pending) {
    for (const folder of holdersOf(parentOf(change.path))) appendTo(inside, folder, change);
    if (!change.oldPath || !hasAny(change, MOVED)) continue;
    appendTo(movedFrom, change.oldPath, change);
    for (const folder of holdersOf(parentOf(change.oldPath))) {
      const holder = deletedAt.get(folder) ?? byPath.get(folder);
      if (holder && isDeletedFolder(holder) && !isUnder(change.path, folder)) appendTo(movedOutOf, folder, change);
    }
  }
  const byId = new Map(pending.map((change) => [changeIdOf(change), change]));
  return { byPath, byId, deletedAt, movedFrom, inside, merged: pending.filter((change) => change.mergeInfo), movedOutOf };
}

/**
 * What checking `changes` checks with them, so the check-in is one cm takes: the private, added or moved folders
 * holding them; for a moved folder, everything inside it but private items (cm takes it all, and they go in only when
 * one is checked); the move away from where an added item now is; for a deleted folder, the moves out of it; for
 * an item at the path of a deleted one, the delete, and for that delete, an added item (cm checks both in by their
 * path); and for a merge's change, all of the merge's ("All merge changes must be checked in together").
 */
export function neededWith(changes: PendingChange[], index: PendingIndex): PendingChange[] {
  return closure(changes, (change, reach, once) => {
    if (change.mergeInfo) once('merge', () => index.merged.forEach(reach));
    forEachFolderAbove(change.path, (folder) => {
      const holder = index.byPath.get(folder);
      if (holder && needsIt(holder)) reach(holder);
    });
    if (isMovedFolder(change)) for (const held of index.inside.get(change.path) ?? []) if (goesInWithMovedFolder(held)) reach(held);
    if (hasAny(change, NEEDED_BY_WHAT_IT_HOLDS) && !hasAny(change, MOVED)) index.movedFrom.get(change.path)?.forEach(reach);
    if (isDeletedFolder(change)) index.movedOutOf.get(change.path)?.forEach(reach);
    const other = otherItemAt(change, index);
    if (other && goesInWithItemAtItsPath(other)) reach(other);
  });
}

/**
 * What unchecking `changes` unchecks with them, the other way round: what a private, added, moved or deleted folder
 * holds; for a change inside a moved folder, the folder and all it holds (it goes in whole or not at all); the item
 * added where a move left; the deleted folder a move leaves; for a delete, the item now at its path, and for an
 * added one there, the delete; and for a merge's change, all of the merge's.
 */
export function needingThem(changes: PendingChange[], index: PendingIndex): PendingChange[] {
  return closure(changes, (change, reach, once) => {
    if (change.mergeInfo) once('merge', () => index.merged.forEach(reach));
    if (isFolder(change) && !isOnlyCheckedOut(change)) index.inside.get(change.path)?.forEach(reach);
    if (goesInWithMovedFolder(change)) {
      forEachFolderAbove(change.path, (folder) => {
        const holder = index.byPath.get(folder);
        if (holder && isMovedFolder(holder)) reach(holder);
      });
    }
    if (change.oldPath && hasAny(change, MOVED)) {
      const there = index.byPath.get(change.oldPath);
      if (there && hasAny(there, NEEDED_BY_WHAT_IT_HOLDS) && !hasAny(there, MOVED)) reach(there);
      forEachFolderAbove(change.oldPath, (folder) => {
        const holder = index.byPath.get(folder);
        if (holder && isDeletedFolder(holder)) reach(holder);
      });
    }
    const other = otherItemAt(change, index);
    if (other && goesInWithItemAtItsPath(change)) reach(other);
  });
}

/**
 * Whether a change goes in, from whether its box is checked, made consistent: one whose needed folder is unchecked
 * doesn't (a new file appearing in a folder the user left out), and one inside a checked moved folder does (a new
 * file appearing in it: cm takes it with the folder). A merge goes in whole or not at all, an item added where a
 * move left, or a deleted folder, only with the moves they need, and an item at the path of a deleted one only with
 * the delete.
 */
export function consistentlyIncluded(isChecked: (change: PendingChange) => boolean, index: PendingIndex): (change: PendingChange) => boolean {
  const wholeMerge = index.merged.every(isChecked);
  // Worked out once per folder and kept: a change then costs a lookup of its folder, as cheap to ask again per row.
  const leftOutAt = new Map<string, boolean>([['', false]]);
  const takenWholeAt = new Map<string, boolean>([['', false]]);

  /** An item where a move left, and a deleted folder, go in only with their moves. */
  const waitsForMove = (change: PendingChange): boolean =>
    (hasAny(change, NEEDED_BY_WHAT_IT_HOLDS) && !hasAny(change, MOVED) && index.movedFrom.get(change.path)?.some((move) => !isChecked(move)) === true) ||
    (isDeletedFolder(change) && index.movedOutOf.get(change.path)?.some((move) => !isChecked(move)) === true);
  /** Whether a folder at or above this one is needed by what it holds and left out: unchecked, or waiting for its move. */
  const leftOut = (folder: string): boolean => {
    const known = leftOutAt.get(folder);
    if (known !== undefined) return known;
    const holder = index.byPath.get(folder);
    const answer = (holder !== undefined && needsIt(holder) && (!isChecked(holder) || waitsForMove(holder))) || leftOut(parentOf(folder));
    leftOutAt.set(folder, answer);
    return answer;
  };
  /** Whether a checked moved folder is at or above this one. */
  const takenWhole = (folder: string): boolean => {
    const known = takenWholeAt.get(folder);
    if (known !== undefined) return known;
    const holder = index.byPath.get(folder);
    const answer = (holder !== undefined && isMovedFolder(holder) && isChecked(holder)) || takenWhole(parentOf(folder));
    takenWholeAt.set(folder, answer);
    return answer;
  };
  const includedNow = (change: PendingChange): boolean => {
    if (change.mergeInfo && !wholeMerge) return false;
    const parent = parentOf(change.path);
    if (leftOut(parent)) return false;
    if (waitsForMove(change)) return false;
    const other = otherItemAt(change, index);
    if (other && goesInWithItemAtItsPath(other) && !isChecked(other)) return false;
    return isChecked(change) || (goesInWithMovedFolder(change) && takenWhole(parent));
  };
  return includedNow;
}

/** The changes a click checks or unchecks (`changeIdOf`): those clicked and what they need, or what needs them (`neededWith`, `needingThem`). */
export function idsCheckedTogether(changes: PendingChange[], include: boolean, index: PendingIndex): string[] {
  return (include ? neededWith(changes, index) : needingThem(changes, index)).map(changeIdOf);
}

/** Whether the change is a delete whose path another item has, or an item added at a deleted one's path: they go in together. */
function goesInWithItemAtItsPath(change: PendingChange): boolean {
  return !!change.pathTaken || isAddedItem(change);
}

/** The deleted item at the path of the item, or the item at the path of the deleted one. */
function otherItemAt(change: PendingChange, index: PendingIndex): PendingChange | undefined {
  return change.pathTaken ? index.byPath.get(change.path) : index.deletedAt.get(change.path);
}

function appendTo(lists: Map<string, PendingChange[]>, key: string, change: PendingChange): void {
  const list = lists.get(key);
  if (list) list.push(change);
  else lists.set(key, [change]);
}

/**
 * The changes reached from `start` by `next`, each once, `start` first: no list is built for a step, and a step shared
 * by many (all of a merge) runs `once`, so a merge of 20,000 changes is walked once, not once per change.
 */
function closure(
  start: PendingChange[],
  next: (change: PendingChange, reach: (found: PendingChange) => void, once: (step: string, run: () => void) => void) => void,
): PendingChange[] {
  const reached = new Map(start.map((change) => [changeIdOf(change), change]));
  const queue = [...start];
  const done = new Set<string>();
  const reach = (found: PendingChange): void => {
    const id = changeIdOf(found);
    if (reached.has(id)) return;
    reached.set(id, found);
    queue.push(found);
  };
  const once = (step: string, run: () => void): void => {
    if (done.has(step)) return;
    done.add(step);
    run();
  };
  for (let change = queue.pop(); change; change = queue.pop()) next(change, reach, once);
  return [...reached.values()];
}

/** A change cm takes with the moved folder holding it: any it checks in, but private items (only with `--private`). */
function goesInWithMovedFolder(change: PendingChange): boolean {
  return isCheckinCandidate(change) && !isPrivateItem(change);
}

function isAddedItem(change: PendingChange): boolean {
  return change.kinds.includes('added');
}

function needsIt(folder: PendingChange): boolean {
  return isFolder(folder) && hasAny(folder, NEEDED_BY_WHAT_IT_HOLDS);
}

function isMovedFolder(change: PendingChange): boolean {
  return isFolder(change) && hasAny(change, MOVED);
}

function isDeletedFolder(change: PendingChange): boolean {
  return isFolder(change) && hasAny(change, DELETED);
}

function isOnlyCheckedOut(folder: PendingChange): boolean {
  return folder.kinds.every((kind) => kind === 'checkedOut');
}

// cm status reads an xlink as a directory (`enDirectory`).
function isFolder(change: PendingChange): boolean {
  return change.itemType === 'directory';
}

function hasAny(change: PendingChange, kinds: ReadonlySet<ChangeKind>): boolean {
  return change.kinds.some((kind) => kinds.has(kind));
}

function isUnder(path: string, folder: string): boolean {
  return path.startsWith(`${folder}/`);
}

/** Calls `visit` with each folder above the path, without building their list. */
function forEachFolderAbove(path: string, visit: (folder: string) => void): void {
  for (let end = path.indexOf('/'); end !== -1; end = path.indexOf('/', end + 1)) visit(path.slice(0, end));
}

