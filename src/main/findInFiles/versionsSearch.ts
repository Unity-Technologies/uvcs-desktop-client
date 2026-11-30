import type { SearchedVersion } from './searchPlan';

/**
 * What reading a version gave: its bytes; `unreadable` where it couldn't be read (purged, gone, a failed download);
 * `notText` where it was known not to hold text without reading it (binary, or past what is diffed).
 */
export type VersionBytes = Buffer | 'unreadable' | 'notText';

/**
 * A search of some files' versions, as `findInFiles` runs it: a diff's (`diffSearch`), or the pending changes'
 * (`pendingChangesSearch`).
 */
export interface VersionsSearch<V extends SearchedVersion> {
  /** The versions it reads, a file's versions next to each other, the one before first. */
  plan: V[];
  /** Asks, once for the whole plan, what its reads need: what the workspace holds at every path read. */
  prepare: () => Promise<void>;
  /** Reads a batch's versions, all asked at once, so what must be downloaded goes in one `cm cat`. */
  readBatch: (batch: readonly V[]) => Promise<VersionBytes>[];
  /** Whether a version is read from the session's downloads (a revision), not from the workspace's disk as it is now. */
  isDownloaded: (version: V) => boolean;
}
