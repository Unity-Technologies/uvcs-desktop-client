import type { FindOptions } from '../textSearch';
import type { DiffEntry } from './diff';
import type { PendingChange } from './pendingChanges';

/** One version of a changed file: the one before the change, or after it. */
export type MatchSide = 'before' | 'after';

/**
 * The files a search looks in, in the order their list shows them (all of them, or those its filter shows): a diff's,
 * or the workspace's pending changes (Changes), whose version before is the revision the workspace loaded and after,
 * the file on its disk.
 */
export type FindInFilesScope = { kind: 'diff'; entries: DiffEntry[] } | { kind: 'pendingChanges'; changes: PendingChange[] };

/** A search of the text of a diff's files, or of the pending changes' (`FindInFilesApi.find`). */
export interface FindInFilesRequest {
  query: string;
  options: FindOptions;
  /** The file types looked in, as the person typed them (`.cs, html`); empty for every file. */
  fileTypes: string;
  files: FindInFilesScope;
  /**
   * Asked by a pause in typing, not on purpose (Enter, an option): what the workspace failed to tell before (a change
   * `cm ls` can't list) isn't asked again (`WorkspaceCopies.loadedRevisions`' `retryFailed`).
   */
  onPause?: true;
}

/**
 * A line of a file where the search matched, once however many times it matched there. Searching both versions, a line
 * whose text is in both is told once, as the version after's; one in only one of them says so (`only`), as the diff
 * marks a line removed or added.
 */
export interface LineMatch {
  /** The version the line and its number are of. */
  side: MatchSide;
  /** One-based, in that version. */
  line: number;
  /**
   * Its text is in this version only (`pairedLines`): removed by the change (before) or added (after); every line of
   * a file in one version only (added, deleted: `onlyVersion`). Not set where a version couldn't be read.
   */
  only?: true;
  /**
   * Its text is in both versions, told once as the version after's; `beforeLine` is its number in the version before.
   * Never set when one version was searched.
   */
  inBoth?: true;
  beforeLine?: number;
  /** The line, or the part of a long one around its first match (`lineExcerpt`). */
  text: string;
  /** Whether the line goes on before and after `text`. */
  cutBefore: boolean;
  cutAfter: boolean;
  /** Where the matches are in `text`, `[start, end)`, in UTF-16 characters as the page counts them. */
  ranges: { start: number; end: number }[];
}

/**
 * The lines a search matched in one of the diff's files, in the order a unified diff shows them: a line removed just
 * before the lines that followed it, the others in the version after's order (`lineMatches`).
 */
export interface FileMatches {
  /** The file's path in its list (`DiffEntry.path`, `PendingChange.path`), which the list selects it by. */
  path: string;
  lines: LineMatch[];
  /**
   * Its lines have a number in each version: an added or deleted file's have them in its one version alone.
   */
  bothVersions: boolean;
}

/** How far a search went. */
export interface FindInFilesProgress {
  /** The versions it reads: both of each file asked that holds text, where it has them. */
  total: number;
  /** The versions read and searched so far. */
  searched: number;
  /** Versions it couldn't read (purged, not found, a failed download), or that turned out binary or too large. */
  unread: number;
  /** Lines matched so far. */
  lines: number;
}

/** How a search ended. */
export interface FindInFilesOutcome {
  progress: FindInFilesProgress;
  /** It stopped before the end: the person stopped it, or started another. */
  stopped: boolean;
  /** It stopped at `MAX_FOUND_LINES`: there are more matches than it shows. */
  capped: boolean;
  /**
   * The revisions it downloaded fit in what the session keeps of downloads (`MAX_KEPT_BYTES`), so a search again reads
   * them with no command. Past it, each search again would download what the cap let go: such files are searched on
   * Enter only, never as one types. What the workspace's disk served counts for nothing.
   */
  fitsInDownloads: boolean;
  /**
   * Why it ended before the end, when it wasn't stopped or capped: a file whose matching took past its time
   * (`tooSlow`: a pattern that slow is slow on every file), or the matcher failing (`matcherFailed`).
   */
  endedBy?: 'tooSlow' | 'matcherFailed';
}

/** The most lines a search keeps: past them, it stops and says there are more. */
export const MAX_FOUND_LINES = 10_000;
