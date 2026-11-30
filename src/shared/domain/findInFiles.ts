import type { FindOptions } from '../textSearch';
import type { DiffEntry } from './diff';

/** The versions of each file a search looks in: both, the one before the change, or the one after. */
export type SearchedSides = 'both' | 'before' | 'after';

/** One version of a diff's file: the one before the change, or after it. */
export type MatchSide = 'before' | 'after';

/** A search of the text of a diff's files (`FindInFilesApi.find`). */
export interface FindInFilesRequest {
  query: string;
  options: FindOptions;
  sides: SearchedSides;
  /** The file types looked in, as the person typed them (`.cs, html`); empty for every file. */
  fileTypes: string;
  /** The diff's files to look in, in the order the list shows them: all of them, or those its filter shows. */
  entries: DiffEntry[];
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
   * Its text is in this version only (`pairedLines`): removed by the change (before) or added (after). Never set when
   * one version was searched, as the other wasn't read to tell.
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
  /** The file's path in the diff (`DiffEntry.path`), which the list selects it by. */
  path: string;
  lines: LineMatch[];
  /**
   * Both its versions were read, so its lines have a number in each: an added or deleted file, or one searched in one
   * version, has its lines' numbers in that version alone.
   */
  bothVersions: boolean;
}

/** How far a search went. */
export interface FindInFilesProgress {
  /** The versions it looks in: those of the files asked that hold text to search, on the sides asked. */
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
}

/** The most lines a search keeps: past them, it stops and says there are more. */
export const MAX_FOUND_LINES = 10_000;
