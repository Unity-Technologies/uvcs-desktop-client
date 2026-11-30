import type { FileMatches, FindInFilesOutcome, FindInFilesProgress, FindInFilesRequest } from '@shared/domain/findInFiles';
import { matchPattern, type FindOptions } from '@shared/textSearch';
import { pluralize, pluralizeAtLeast } from '../../lib/text';
import type { FindText } from '../diff/viewer/codeFind';

/**
 * A search of a diff's files or the pending changes as the window knows it: nothing asked yet, or one asked, with what
 * it found so far.
 */
export type FindInFilesSearch =
  /** Nothing searched, or the field emptied: what's known of the files stays (`fitsInDownloads`). */
  | { kind: 'idle'; fitsInDownloads?: false }
  | {
      kind: 'searching' | 'done' | 'stopped' | 'failed';
      searchId: string;
      /** What it searches for: what the diff marks at a line it found. */
      text: FindText;
      /** The files matched, in the order found: the diff's list order. */
      files: FileMatches[];
      /**
       * What the search it replaced showed, its files and their text, still on screen until this one finds its first
       * line or ends: typing never blanks the results between two searches (`resultsOnScreen`).
       */
      previous: ShownResults | null;
      progress: FindInFilesProgress;
      /** It stopped at its most lines: there are more. */
      capped: boolean;
      /**
       * The revisions the last search to end read fit in the downloads kept (`FindInFilesOutcome.fitsInDownloads`):
       * when they don't, typing doesn't search (`asYouTypeStep`).
       */
      fitsInDownloads: boolean;
      /** Why it ended early (`FindInFilesOutcome.endedBy`), what the status says. */
      endedBy?: FindInFilesOutcome['endedBy'];
      /** Why it failed, for `failed`. */
      message?: string;
    };

export type FindInFilesAction =
  | { kind: 'started'; searchId: string; text: FindText }
  | { kind: 'found'; searchId: string; found: FileMatches[]; progress: FindInFilesProgress }
  | { kind: 'ended'; searchId: string; outcome: FindInFilesOutcome }
  | { kind: 'failed'; searchId: string; message: string }
  /** The text searched for was emptied: nothing shows. */
  | { kind: 'cleared' };

const NO_PROGRESS: FindInFilesProgress = { total: 0, searched: 0, unread: 0, lines: 0 };
const NO_FILES: FileMatches[] = [];

/** The results on screen: their files, and the text they were found with (null for none). */
export interface ShownResults {
  files: FileMatches[];
  text: FindText | null;
}

/**
 * The search after an action. A search started replaces the one before, whose results stay on screen until it finds
 * its first line or ends (`previous`); what a search no longer shown sends (one stopped, still sending its last batch)
 * is dropped. A batch's files join those found; a path found again (two entries of a diff sharing it) gains its lines.
 * A search done sent every batch before it answered, but its answer and its batches come by different ways (the
 * call's reply, `filesFound` events), and a fast search's answer may come first: a batch after it is kept, its
 * progress the answer's.
 */
export function nextFindInFilesSearch(search: FindInFilesSearch, action: FindInFilesAction): FindInFilesSearch {
  if (action.kind === 'cleared') return search.fitsInDownloads === false ? { kind: 'idle', fitsInDownloads: false } : { kind: 'idle' };
  if (action.kind === 'started') {
    return {
      kind: 'searching',
      searchId: action.searchId,
      text: action.text,
      files: [],
      previous: shownBefore(search),
      progress: NO_PROGRESS,
      capped: false,
      fitsInDownloads: search.fitsInDownloads !== false,
    };
  }
  if (search.kind === 'idle' || search.searchId !== action.searchId) return search;
  if (action.kind === 'failed') return { ...search, kind: 'failed', message: action.message, previous: null };
  if (action.kind === 'found') {
    const previous = action.found.length > 0 ? null : search.previous;
    if (search.kind === 'searching') return { ...search, files: withFound(search.files, action.found), previous, progress: action.progress };
    return search.kind === 'done' ? { ...search, files: withFound(search.files, action.found) } : search;
  }
  const { outcome } = action;
  // Stopped before a line of its own (Stop, Esc, leaving the view), the results before it stay on screen.
  const previous = outcome.stopped && search.files.length === 0 ? search.previous : null;
  return {
    ...search,
    kind: outcome.stopped ? 'stopped' : 'done',
    progress: outcome.progress,
    capped: outcome.capped,
    // Only a search that ran to the end knows what all its files cost: one cut short can only tell they're too many.
    fitsInDownloads: ranToEnd(outcome) ? outcome.fitsInDownloads : search.fitsInDownloads && outcome.fitsInDownloads,
    previous,
    ...(outcome.endedBy && { endedBy: outcome.endedBy }),
  };
}

/** Whether a search read every file it planned: neither stopped, capped, nor ended early (`endedBy`). */
function ranToEnd(outcome: FindInFilesOutcome): boolean {
  return !outcome.stopped && !outcome.capped && outcome.endedBy === undefined;
}

/**
 * The results on screen and their text: the search's own, or those of the one it replaced while it has found none
 * yet. What a selected line marks in the diff is that text, never the one typed since.
 */
export function resultsOnScreen(search: FindInFilesSearch): ShownResults {
  if (search.kind === 'idle') return { files: NO_FILES, text: null };
  return search.previous ?? { files: search.files, text: search.text };
}

/** What a new search keeps on screen: the results shown now, unless none. */
function shownBefore(search: FindInFilesSearch): ShownResults | null {
  const shown = resultsOnScreen(search);
  return shown.files.length > 0 ? shown : null;
}

function withFound(files: readonly FileMatches[], found: readonly FileMatches[]): FileMatches[] {
  const merged = [...files];
  for (const file of found) {
    const at = merged.findIndex((one) => one.path === file.path);
    if (at === -1) merged.push(file);
    else merged[at] = { ...merged[at]!, lines: [...merged[at]!.lines, ...file.lines] };
  }
  return merged;
}

/** How far the search went, from 0 to 1: the progress bar's. */
export function searchedShare(search: FindInFilesSearch): number {
  if (search.kind === 'idle' || search.progress.total === 0) return search.kind === 'searching' ? 0 : 1;
  return search.progress.searched / search.progress.total;
}

/** The text in the field, as a search would take it: none, a regular expression that doesn't compile yet, or one to search. */
export type TypedQuery = 'empty' | 'invalid' | 'valid';

export function typedQuery(query: string, options: FindOptions): TypedQuery {
  if (query === '') return 'empty';
  return matchPattern(query, options) === null ? 'invalid' : 'valid';
}

/** What the status line says of a regular expression typed halfway. */
export const INVALID_PATTERN = 'Not a valid regular expression';

/** What the status line says of a search ended at a file its pattern took too long on. */
export const TOO_SLOW_PATTERN = 'This regular expression is too slow to search. Try a simpler one.';

/** What the status line says of a search ended at a file too long to match with plain text (a huge file). */
export const TOO_SLOW_FILES = 'These files take too long to search.';

/** What the status line says of a search the matcher failed in. */
export const MATCHER_FAILED = "Couldn't search the files. Try again.";

/** What the status line notes once a search read more than the downloads keep: typing no longer searches. */
export const SEARCH_ON_ENTER = 'Too much to search as you type. Press Enter to search.';

/**
 * What the search's status line says: what it found, of the versions shown (`shown`, `filesShown`: "32 lines in 3
 * files"), after "Searching…" while it runs (alone while the results on screen are the search's before) or
 * "Stopped" once stopped; that some files couldn't be searched; that typing doesn't search past the downloads kept;
 * that the text isn't a valid regular expression; nothing before a search, and "No lines match" once a search found
 * none.
 */
export function findInFilesStatus(
  search: FindInFilesSearch,
  shown: readonly FileMatches[] = search.kind === 'idle' ? [] : search.files,
  typed: TypedQuery = 'valid',
): { text: string; note: string | null } | null {
  if (typed === 'invalid') return { text: INVALID_PATTERN, note: null };
  if (search.kind === 'idle' || search.kind === 'failed') return null;
  const lines = shown.reduce((sum, file) => sum + file.lines.length, 0);
  const found = lines === 0 ? null : `${pluralizeAtLeast(lines, search.capped, 'line')} in ${pluralize(shown.length, 'file')}`;
  // What to do comes first; not while the search Enter started runs.
  const hold = search.kind !== 'searching' && !search.fitsInDownloads ? SEARCH_ON_ENTER : null;
  const note = hold ?? (search.progress.unread > 0 ? "Some files couldn't be searched" : search.capped ? 'Showing the first lines found' : null);
  if (search.kind === 'searching') return { text: found && search.previous === null ? `Searching… ${found}` : 'Searching…', note };
  if (search.kind === 'stopped') return { text: found ? `Stopped · ${found}` : 'Stopped', note };
  // Ended early: why, after the lines it listed if any; what to do (press Enter) comes first all the same.
  if (search.endedBy) return found ? { text: found, note: hold ?? endedByText(search) } : { text: endedByText(search), note: hold };
  return { text: found ?? `No lines match “${search.text.query}”`, note };
}

/** Why a search ended early, in the status line's words: a pattern too slow (or plain text, on a huge file), a failure. */
function endedByText(search: Extract<FindInFilesSearch, { searchId: string }>): string {
  if (search.endedBy === 'matcherFailed') return MATCHER_FAILED;
  return search.text.options.regex ? TOO_SLOW_PATTERN : TOO_SLOW_FILES;
}

/**
 * What typing in the field or the file types does: an emptied text clears the results; a regular expression typed
 * halfway searches nothing (the status says so); past the downloads kept, nothing until Enter; else a search once
 * typing pauses (`SEARCH_PAUSE_MS`).
 */
export function asYouTypeStep(typed: TypedQuery, search: FindInFilesSearch): 'clear' | 'hold' | 'searchOnPause' {
  if (typed === 'empty') return 'clear';
  if (typed === 'invalid' || search.fitsInDownloads === false) return 'hold';
  return 'searchOnPause';
}

/**
 * Whether a pause asks the search the last one asked already (a letter typed and erased): it asks nothing. The files
 * are the same list (`FindInFilesScope`, as its owner keeps it), the text, options and file types alike.
 */
export function sameSearch(last: FindInFilesRequest | null, next: FindInFilesRequest): boolean {
  if (last === null) return false;
  const { matchCase, wholeWord, regex } = next.options;
  return (
    last.files === next.files &&
    last.query === next.query &&
    last.fileTypes === next.fileTypes &&
    last.options.matchCase === matchCase &&
    last.options.wholeWord === wholeWord &&
    last.options.regex === regex
  );
}

/**
 * Whether a pause asks nothing: it repeats the search asked last (`sameSearch`), and that one is still running or
 * ran to its end. One that was stopped (Stop, the pane closed), failed or ended early is asked again: typing retries it.
 */
export function pauseRepeats(search: FindInFilesSearch, last: FindInFilesRequest | null, next: FindInFilesRequest): boolean {
  if (!sameSearch(last, next)) return false;
  return search.kind === 'searching' || (search.kind === 'done' && search.endedBy === undefined);
}

/** How long typing pauses before it searches: a word typed at speed asks one search, not one per letter. */
export const SEARCH_PAUSE_MS = 300;
