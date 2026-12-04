import type { MergeLinkType } from './branchExplorer';

export type ChangeKind =
  | 'added'
  | 'checkedOut'
  | 'changed'
  | 'copied'
  | 'replaced'
  | 'deleted'
  | 'locallyDeleted'
  | 'moved'
  | 'locallyMoved'
  | 'private'
  | 'ignored'
  | 'cloaked'
  | 'hiddenChanged';

export type ItemType = 'file' | 'binaryFile' | 'directory' | 'symlink' | 'xlink';

export interface PendingChange {
  /** Workspace-relative path using forward slashes, e.g. `src/app.ts`. */
  path: string;
  /** Previous path for moved items. */
  oldPath?: string;
  /** All the states of the item; an item can be moved and changed at the same time. */
  kinds: ChangeKind[];
  itemType: ItemType;
  size: number;
  lastModified: string;
  /** e.g. `Merge from 2`, when the change comes from a pending merge. */
  mergeInfo?: string;
  similarityPercent?: number;
  /** The changelist the change belongs to; undefined for the default changelist. */
  changelist?: string;
  /**
   * A deleted item whose path another pending item now has: kept on disk and private, or a new item added there.
   * They are different items, so each is a change of its own.
   */
  pathTaken?: true;
}

/** A file deleted from disk and a new one that could be one moved file, by their workspace paths. */
export interface MovePair {
  deleted: string;
  added: string;
}

/**
 * How alike a pair's files are, from 0 to 1 (`main/workspace/moveSimilarity`). `notPairable` where `cm`'s move
 * detection wouldn't pair them (a text file with a binary one, binary files of other extensions), `notMeasured` where
 * it can't tell (a file too large to diff, or unreadable).
 */
export type MoveSimilarity = number | 'notPairable' | 'notMeasured';

export interface Changelist {
  name: string;
  description: string;
}

export interface PendingChangesSnapshot {
  changes: PendingChange[];
  /** User changelists (the default one is implicit). */
  changelists: Changelist[];
  /** The merges the changes come from, each once: checking in records them as merge links. */
  mergeLinks: PendingMergeLink[];
}

/** A merge (or cherry pick, subtractive, interval) done in the workspace and not checked in yet. */
export interface PendingMergeLink {
  type: MergeLinkType;
  sourceChangeset: number;
  /** Where an interval starts (it takes the changesets after it, up to the source); undefined for the rest. */
  intervalStart?: number;
}

export interface PendingChangesFilter {
  showPrivate: boolean;
  showIgnored: boolean;
  showCloaked: boolean;
  showHiddenChanged: boolean;
  detectLocalMoves: boolean;
  /** Minimum similarity for the local-move detection. */
  moveSimilarityPercent: number;
}

export const DEFAULT_PENDING_CHANGES_FILTER: PendingChangesFilter = {
  showPrivate: true,
  showIgnored: false,
  showCloaked: false,
  showHiddenChanged: false,
  detectLocalMoves: true,
  moveSimilarityPercent: 20,
};

/**
 * What tells a change from the others: its path, but for a deleted item whose path another change has (`pathTaken`).
 * No workspace path starts with `/`.
 */
export function changeIdOf(change: PendingChange): string {
  return change.pathTaken ? `//deleted/${change.path}` : change.path;
}

/**
 * The changes by path. Where a deleted item shares its path with another change (`pathTaken`), the path is the other's:
 * what a path opens or names is the item that is there.
 */
export function changesByPath(changes: readonly PendingChange[]): Map<string, PendingChange> {
  const byPath = new Map<string, PendingChange>();
  for (const change of changes) if (!change.pathTaken || !byPath.has(change.path)) byPath.set(change.path, change);
  return byPath;
}

/**
 * A checkout without edits (`cm status --iscochanged` reads it `CO`, not `CO+CH`): checking it in or undoing it only
 * releases the item.
 */
export function isUnchangedCheckout(change: PendingChange): boolean {
  return change.kinds.length > 0 && change.kinds.every((kind) => kind === 'checkedOut');
}

/**
 * Where the workspace's tree holds the revision a change was loaded from: a file moved on disk (`locallyMoved`) at its
 * old path, as `cm` hasn't moved it; one moved with `cm mv` at its new one, like any other change.
 */
export function loadedPathOf(change: Pick<PendingChange, 'path' | 'oldPath' | 'kinds'>): string {
  return change.kinds.includes('locallyMoved') ? (change.oldPath ?? change.path) : change.path;
}

export interface CheckinRequest {
  /** What `checkinPathsOf` gives: cm takes everything under each path. */
  paths: string[];
  comment: string;
  /** Private items go in (`--private`, every one under the paths): only when the user checked one. */
  addsPrivate: boolean;
  /** Private items added (`cm add -R`) before the checkin, in place of `--private`. */
  addsFirst?: string[];
}

/**
 * What `cm checkin` did: the changeset it created, or none (`noChanges`) when nothing was left to record. Before
 * recording, it undoes the checkouts whose content is the loaded revision's, so checking in only those releases them.
 */
/**
 * Change requests a comment names (`[apply-change:…]`) that no review had pending: `cm` made the changeset, or saved
 * the comment, then failed, applying none of the named requests. `logEntryId`: that failure's entry in the command
 * log, which the window marks handled, as no failure to point at.
 */
export interface ChangeRequestsNotApplied {
  requests: string[];
  logEntryId: number;
}

/** What a checkin did; `changeRequestsNotApplied` when its comment named requests no review had pending. */
export type CheckinResult = { kind: 'created'; changesetId: number; branch: string; changeRequestsNotApplied?: ChangeRequestsNotApplied } | { kind: 'noChanges' };

export type FilterRuleList = 'ignore' | 'cloaked' | 'hidden';
