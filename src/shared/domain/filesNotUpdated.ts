/**
 * Why an update or a switch left a file as it was:
 * - `inUse`: another program held it open; trying again once it's closed brings it.
 * - `changedHere`: a partial workspace's file the user changed, which the update skips; Incoming merges it.
 * - `other`: anything else the disk refused (permissions, names), in `cm`'s words.
 */
export type NotUpdatedReason = 'inUse' | 'changedHere' | 'other';

/** A file an update or a switch couldn't write: the rest of the workspace moved on without it. */
export interface FileNotUpdated {
  /** Relative to the workspace, with forward slashes. */
  path: string;
  reason: NotUpdatedReason;
  /** What `cm` said, without the path. */
  message: string;
}

/** What an update brought, beyond the files it wrote. */
export interface UpdateOutcome {
  notUpdated: FileNotUpdated[];
}
