import { isUnchangedCheckout, type ChangeKind, type PendingChange } from '@shared/domain/pendingChanges';

export type ChangeCategory = 'changed' | 'added' | 'deleted' | 'moved' | 'private' | 'ignored' | 'cloaked' | 'hidden';

/** Kinds that put a change in each category; earlier categories in `CATEGORY_PRECEDENCE` win. */
const CATEGORY_KINDS: Record<ChangeCategory, ChangeKind[]> = {
  added: ['added', 'copied'],
  deleted: ['deleted', 'locallyDeleted'],
  moved: ['moved', 'locallyMoved'],
  changed: ['checkedOut', 'changed', 'replaced'],
  private: ['private'],
  ignored: ['ignored'],
  cloaked: ['cloaked'],
  hidden: ['hiddenChanged'],
};

const CATEGORY_PRECEDENCE: ChangeCategory[] = ['added', 'deleted', 'moved', 'changed', 'private', 'ignored', 'cloaked', 'hidden'];

/** Each kind's category, as its place in `CATEGORY_PRECEDENCE`: a list of 100,000 changes asks for thousands of categories a render. */
const KIND_PRECEDENCE = new Map(CATEGORY_PRECEDENCE.flatMap((category, index) => CATEGORY_KINDS[category].map((kind) => [kind, index] as const)));

export function categoryOf(change: PendingChange): ChangeCategory {
  let first = CATEGORY_PRECEDENCE.length;
  for (const kind of change.kinds) first = Math.min(first, KIND_PRECEDENCE.get(kind) ?? first);
  return CATEGORY_PRECEDENCE[first] ?? 'changed';
}

/** Whether the kind says the content changed (as opposed to the item being moved, added...). */
export function isContentKind(kind: ChangeKind): boolean {
  return kind === 'changed' || kind === 'replaced';
}

/** Whether the file content differs from the loaded revision (as opposed to only being moved, added...). */
export function hasContentChanges(change: PendingChange): boolean {
  return change.kinds.some(isContentKind);
}

/** A moved file whose content changed too: its row shows C and M, and both filter chips find it. */
export function isMovedAndChanged(change: PendingChange): boolean {
  return categoryOf(change) === 'moved' && hasContentChanges(change);
}

/**
 * Whether the row says "No edits": a file checked out and left as it was, which otherwise shares its C with edited
 * files. Not a folder: its checkout comes with what was added, moved or deleted under it. Nor a file a merge checked
 * out: checking it in records the merge.
 */
export function showsNoEdits(change: PendingChange): boolean {
  return isUnchangedCheckout(change) && change.itemType !== 'directory' && !change.mergeInfo;
}

/** Whether the item is in the workspace on disk, so it can be opened or revealed. */
export function existsOnDisk(change: PendingChange): boolean {
  return !change.kinds.includes('deleted') && !change.kinds.includes('locallyDeleted');
}

/**
 * A private item, which goes in only with `--private`. Not a delete whose path a file on disk holds: cm lists it as
 * private too, and `--private` would add it back.
 */
export function isPrivateItem(change: PendingChange): boolean {
  return categoryOf(change) === 'private';
}

/** A delete whose item is still on disk (Keep on disk): cm lists it both deleted and private. */
export function isDeletedOnDiskStill(change: PendingChange): boolean {
  return change.kinds.includes('private') && !isPrivateItem(change);
}

/** Private, ignored and cloaked items are not under version control (yet). */
export function isControlled(change: PendingChange): boolean {
  return !['private', 'ignored', 'cloaked'].includes(categoryOf(change));
}

/** Whether the workspace is its branch but for files never checked in (private, ignored, cloaked). */
export function matchesBranch(changes: PendingChange[]): boolean {
  return !changes.some(isControlled);
}

/**
 * Whether a shelve can take the change: `cm shelveset create` shelves only what is under version control, and follows
 * a link it is given to the file it points to (it has no `--symlink`).
 */
export function isShelvable(change: PendingChange): boolean {
  return isControlled(change) && change.itemType !== 'symlink';
}

/** Whether the item has revisions to show (history, annotations): added and copied items get their first at checkin. */
export function hasRevisions(change: PendingChange): boolean {
  return isControlled(change) && categoryOf(change) !== 'added';
}

const DELETABLE_CATEGORIES: ChangeCategory[] = ['added', 'changed', 'moved', 'deleted'];

/** Kinds whose delete can't be checked in: one already deleted, and a merge's replaced item, whose delete was never tried. */
const UNDELETABLE_KINDS: ChangeKind[] = ['deleted', 'replaced'];

/**
 * Whether deleting the item (`cm remove`) leaves a delete to check in: an added, edited, moved (in the app or on disk)
 * or locally deleted item. A move made on disk is deleted at its old path, so it needs one. Not a change a pending
 * merge brought, whose delete was never tried.
 */
export function canBeDeleted(change: PendingChange): boolean {
  if (change.mergeInfo !== undefined || change.kinds.some((kind) => UNDELETABLE_KINDS.includes(kind))) return false;
  if (change.kinds.includes('locallyMoved') && change.oldPath === undefined) return false;
  return DELETABLE_CATEGORIES.includes(categoryOf(change));
}

/** Changes that are checked in by default. Ignored, cloaked and hidden files are only shown for reference. */
export function isCheckinCandidate(change: PendingChange): boolean {
  return !['ignored', 'cloaked', 'hidden'].includes(categoryOf(change));
}

const KIND_LABELS: Record<ChangeKind, string> = {
  added: 'Added',
  checkedOut: 'Checked out',
  changed: 'Changed',
  copied: 'Copied',
  replaced: 'Replaced',
  deleted: 'Deleted',
  locallyDeleted: 'Deleted locally',
  moved: 'Moved',
  locallyMoved: 'Moved locally',
  private: 'Private',
  ignored: 'Ignored',
  cloaked: 'Cloaked',
  hiddenChanged: 'Hidden change',
};

export function describeKinds(change: PendingChange): string {
  return describeKindList(change.kinds);
}

/** The kinds in words, in their order: "Checked out, Changed". */
export function describeKindList(kinds: readonly ChangeKind[]): string {
  return kinds.map((kind) => KIND_LABELS[kind]).join(', ');
}

/** The user changelist a change is in, or null for the default changelist, which `cm` names nowhere. */
export function changelistNameOf(change: PendingChange): string | null {
  return change.changelist || null;
}
