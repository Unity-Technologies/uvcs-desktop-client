import type { UpdateOutcome } from './filesNotUpdated';
import type { Changeset } from './changeset';
import type { DiffEntry } from './diff';
import type { FileConflictResolution } from './merge';

/**
 * Where the workspace stands on its branch, as its workspace info tells: what the incoming check compares the branch
 * head with. Null off a branch (a changeset, label or shelve).
 */
export type LoadedBranch = BranchAtChangeset | PartialBranch | null;

/** A workspace loaded from one changeset of its branch. */
export interface BranchAtChangeset {
  branch: string;
  loadedChangeset: number;
}

/**
 * A partial workspace on a branch: each of its items may be at another changeset of the branch, so no one changeset
 * tells where it stands; what comes in is told by comparing its items with the branch head's (`PartialIncomingChanges`).
 */
export interface PartialBranch {
  branch: string;
  partial: true;
}

/** A cheap check of how far behind its branch head the workspace is. */
export type IncomingSummary = BranchIncoming | PartialIncoming | NothingDownloaded | NothingIncoming;

/**
 * The changeset every repository starts with, empty. A workspace on a branch loaded from it has downloaded nothing:
 * `cm workspace create` leaves a new workspace there, on /main, until its first update (`hasDownloadedNothing`).
 */
export const EMPTY_CHANGESET = 0;

/** Whether a workspace loaded from `loadedChangeset` of its branch has downloaded nothing yet (`NothingDownloaded`). */
export function hasDownloadedNothing({ loadedChangeset }: BranchAtChangeset): boolean {
  return loadedChangeset === EMPTY_CHANGESET;
}

/**
 * A workspace on a branch that has downloaded nothing yet (`hasDownloadedNothing`) while the branch has changesets: a
 * new one before its first update, or one whose first update failed or was stopped. Updating brings the whole branch,
 * so nothing is counted or listed as incoming: from changeset 0, that's the repository's whole history and every file.
 */
export interface NothingDownloaded {
  branch: string;
  nothingDownloaded: true;
  /** The branch head, which its first update brings. */
  headChangeset: number;
}

/** How many incoming changesets a page of Incoming reads at a time, newest first. */
export const INCOMING_CHANGESETS_PAGE = 200;

export interface BranchIncoming {
  branch: string;
  loadedChangeset: number;
  headChangeset: number;
  /** How many changesets came in, up to what was read: with `countCapped`, at least this many. */
  changesetCount: number;
  /**
   * There are more than `changesetCount`: reads stop counting (100 for the check, a page for Incoming), so a workspace
   * 100,000 changesets behind costs the server as much as one 100 behind. Shown as "100+".
   */
  countCapped: boolean;
  /** Who checked in the incoming changesets counted, newest first, each once. */
  authors: string[];
}

/** What updating a partial workspace brings, counted in its items rather than in changesets. */
export interface PartialIncoming {
  branch: string;
  partial: true;
  /** The branch head the items were compared with. */
  headChangeset: number;
  /** How many of the workspace's items the head changes, moves, removes or adds to its folders. */
  itemCount: number;
}

/** Off a branch (a changeset, label or shelve), nothing comes in, and there is no head to be behind of. */
export interface NothingIncoming {
  branch: null;
  changesetCount: 0;
  countCapped: false;
  authors: [];
}

/** A file changed both locally and by an incoming changeset. Updating needs to merge it. */
export interface UpdateConflict {
  /** Workspace-relative path, e.g. `src/app.ts`. */
  path: string;
  isBinary: boolean;
  /** The revision the workspace has loaded (the common ancestor). */
  baseRevisionId: number;
  /** The revision on the branch head. */
  incomingRevisionId: number;
  /** The repository both revisions belong to: the workspace's, or under an xlink the xlinked one. */
  repository: string;
}

export type IncomingChanges = ChangesetIncomingChanges | PartialIncomingChanges | NothingDownloaded;

/** What updating a workspace loaded from one changeset brings: the changesets after it, and the files they change. */
export type ChangesetIncomingChanges = BranchIncomingChanges | (NothingIncoming & IncomingDetails);

/**
 * What updating a partial workspace brings: its items that differ on the branch head. Updating a partial workspace
 * takes each item to the head, whatever changesets brought it there, so there are no changesets to list.
 */
export interface PartialIncomingChanges {
  branch: string;
  partial: true;
  headChangeset: number;
  items: PartialIncomingItem[];
}

/**
 * How the head differs from an item the workspace has: `changed` its content, `moved` its name or folder (its content
 * may have changed too), `removed` from the branch, or `added`: new in a folder the workspace has.
 */
export type PartialIncomingKind = 'changed' | 'moved' | 'removed' | 'added';

export interface PartialIncomingItem {
  kind: PartialIncomingKind;
  /** Workspace-relative path with forward slashes: where the head puts it, or where it is for a `removed` one. */
  path: string;
  /** Where it is in the workspace, for a `moved` one. */
  oldPath?: string;
  isDirectory: boolean;
  /**
   * Changed locally and on the head. Updating a partial workspace keeps the local version unless Incoming merges it:
   * otherwise the head's comes in only once the local change is checked in, shelved or undone.
   */
  conflict: boolean;
  /** The revision the workspace has; null for an `added` one. */
  loadedRevisionId: number | null;
  /** The head's revision; null for a `removed` one. */
  headRevisionId: number | null;
  /**
   * The repository its revisions belong to (`pnunit@acme@cloud`), for an item inside an xlink; unset for the
   * workspace's own repository.
   */
  repository?: string;
}

export type BranchIncomingChanges = BranchIncoming & IncomingDetails;

interface IncomingDetails {
  /** The newest `INCOMING_CHANGESETS_PAGE`, newest first; `incomingChangesets` reads the older ones, page by page. */
  changesets: Changeset[];
  /** Older incoming changesets than those in `changesets` remain to be read. */
  moreChangesets: boolean;
  /** Every item that changes between the loaded changeset and the head. */
  files: DiffEntry[];
  conflicts: UpdateConflict[];
  /**
   * Locally changed files that the branch deleted or moved. They can't be merged while updating:
   * the user has to check them in, shelve them or undo them first.
   */
  blockedPaths: string[];
  /** The read-only xlinks the update points elsewhere, by path; unset when it moves none. */
  readOnlyXlinks?: string[];
  /** Set while those xlinks stop the update: the workspace has pending changes (`findReadOnlyXlinkStop`). */
  readOnlyXlinkStop?: ReadOnlyXlinkStop;
}

/**
 * `cm update` won't move a read-only xlink while the workspace has any pending change ("Read-only Xlinks changes are
 * not currently supported…"), whether or not they collide: the update needs them set aside first.
 */
export interface ReadOnlyXlinkStop {
  /** The read-only xlinks the update moves. */
  xlinks: string[];
  /** Pending changes inside those xlinks: no shelve can hold them, so they have to be undone. */
  changesInside: string[];
}

/** A page of incoming changesets, newest first, and whether older ones remain. */
export interface IncomingChangesetPage {
  changesets: Changeset[];
  more: boolean;
}

/** Which incoming changesets to read: the newest `limit` after the loaded one, older than `olderThan` when given. */
export interface IncomingChangesetsRequest {
  branch: string;
  loadedChangeset: number;
  olderThan?: number;
  limit: number;
}

/**
 * How to resolve an update conflict, keyed by path. `source` keeps the incoming version,
 * `destination` keeps the local one, `base` the revision the workspace had loaded.
 */
export type UpdateResolutions = Record<string, FileConflictResolution>;

/** A partial workspace's update that merges its files changed both locally and on the branch head. */
export interface PartialMergeUpdate {
  /** What `cm partial update` takes, relative to the workspace; none updates everything it loads. */
  paths?: string[];
  /** The files the update brings that changed locally too: each gets the resolution `resolutions` holds for its path. */
  conflicts: UpdateConflict[];
  resolutions: UpdateResolutions;
}

export interface UpdateResult extends UpdateOutcome {
  /** Where the local versions of the conflicting files were saved before updating. */
  backupDirectory: string | null;
}

/** The locally changed files the branch deleted or moved, shelved so the workspace could update. */
export interface ShelvedForUpdate extends UpdateOutcome {
  shelveId: number;
  count: number;
  /** False when other files still need merging: the workspace waits for them in Incoming. */
  updated: boolean;
  /** Where the local versions of the merged files were saved, when it updated merging some. */
  backupDirectory: string | null;
}
