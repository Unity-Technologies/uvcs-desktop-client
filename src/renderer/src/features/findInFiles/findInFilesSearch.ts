import type { FileMatches, FindInFilesOutcome, FindInFilesProgress } from '@shared/domain/findInFiles';
import type { DiffEntry } from '@shared/domain/diff';
import { pluralize, pluralizeAtLeast } from '../../lib/text';

/** A search of a diff's files as the window knows it: nothing asked yet, or one asked, with what it found so far. */
export type FindInFilesSearch =
  | { kind: 'idle' }
  | {
      kind: 'searching' | 'done' | 'stopped' | 'failed';
      searchId: string;
      query: string;
      /** The files matched, in the order found: the diff's list order. */
      files: FileMatches[];
      progress: FindInFilesProgress;
      /** It stopped at its most lines: there are more. */
      capped: boolean;
      /** Why it failed, for `failed`. */
      message?: string;
    };

export type FindInFilesAction =
  | { kind: 'started'; searchId: string; query: string }
  | { kind: 'found'; searchId: string; found: FileMatches[]; progress: FindInFilesProgress }
  | { kind: 'ended'; searchId: string; outcome: FindInFilesOutcome }
  | { kind: 'failed'; searchId: string; message: string };

const NO_PROGRESS: FindInFilesProgress = { total: 0, searched: 0, unread: 0, lines: 0 };

/**
 * The search after an action. A search started replaces the one before; what a search no longer shown sends (one
 * stopped, still sending its last batch) is dropped. A batch's files join those found; a path found again (two entries
 * of a diff sharing it) gains its lines. A search done sent every batch before it answered, but its answer and its
 * batches come by different ways (the call's reply, `filesFound` events), and a fast search's answer may come first:
 * a batch after it is kept, its progress the answer's.
 */
export function nextFindInFilesSearch(search: FindInFilesSearch, action: FindInFilesAction): FindInFilesSearch {
  if (action.kind === 'started') return { kind: 'searching', searchId: action.searchId, query: action.query, files: [], progress: NO_PROGRESS, capped: false };
  if (search.kind === 'idle' || search.searchId !== action.searchId) return search;
  if (action.kind === 'failed') return { ...search, kind: 'failed', message: action.message };
  if (action.kind === 'found') {
    if (search.kind === 'searching') return { ...search, files: withFound(search.files, action.found), progress: action.progress };
    return search.kind === 'done' ? { ...search, files: withFound(search.files, action.found) } : search;
  }
  const { outcome } = action;
  return { ...search, kind: outcome.stopped ? 'stopped' : 'done', progress: outcome.progress, capped: outcome.capped };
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

/**
 * What the search's status line says: what it found, of the versions shown (`shown`, `filesShown`: "32 lines in 3
 * files"), after "Searching…" while it runs or
 * "Stopped" once stopped; that some files couldn't be read; nothing before a search, and "No lines match" once a
 * search found none.
 */
export function findInFilesStatus(search: FindInFilesSearch, shown: readonly FileMatches[] = search.kind === 'idle' ? [] : search.files): { text: string; note: string | null } | null {
  if (search.kind === 'idle' || search.kind === 'failed') return null;
  const lines = shown.reduce((sum, file) => sum + file.lines.length, 0);
  const found = lines === 0 ? null : `${pluralizeAtLeast(lines, search.capped, 'line')} in ${pluralize(shown.length, 'file')}`;
  const note = search.progress.unread > 0 ? "Some files couldn't be read" : search.capped ? 'Showing the first lines found' : null;
  if (search.kind === 'searching') return { text: found ? `Searching… ${found}` : 'Searching…', note };
  if (search.kind === 'stopped') return { text: found ? `Stopped · ${found}` : 'Stopped', note };
  return { text: found ?? `No lines match “${search.query}”`, note };
}

/**
 * Whether changing how the search matches searches again: once a search ran, with the
 * text in the field; a click on an option is deliberate, where typing never searches.
 */
export function searchesAgain(search: FindInFilesSearch, query: string): boolean {
  return search.kind !== 'idle' && query !== '';
}

/** How many of the diff's files a search reads: its text files, never a folder, a binary, a link or an xlink. */
export function searchableFileCount(entries: readonly DiffEntry[]): number {
  return entries.filter((entry) => entry.itemType === 'file').length;
}
