// Find in files (docs/features/find-in-files.md): the text of a diff's files searched in the main process, its
// matches sent to the window as each batch of files is searched. `cm` searches no content, so each version is read:
// from the workspace's disk where it holds it unchanged, else from what this session already downloaded, else
// downloaded with the rest of its batch in one `cm cat` (`RevisionDownloads`, which keeps it for the next search).

import type { FileMatches, FindInFilesOutcome, FindInFilesProgress, FindInFilesRequest, LineMatch } from '@shared/domain/findInFiles';
import { MAX_FOUND_LINES } from '@shared/domain/findInFiles';
import type { Place } from '@shared/domain/place';
import { looksBinary, MAX_TEXT_BYTES } from '../files/fileContent';
import type { WorkspaceCopies } from '../files/WorkspaceCopies';
import type { RevisionDownloads } from '../unity/RevisionDownloads';
import { lineMatches } from './lineMatches';
import { fileTypesOf, searchPlan, type SearchedRevision } from './searchPlan';

/**
 * The versions read as one batch: as many as one `cm cat` downloads (`RevisionDownloads`' `MAX_BATCH_BYTES` of
 * revisions of unknown size), whose matches are sent together. The next batch is asked as this one is searched, so at
 * most two `cm cat`s of a search run at once and the server is never asked for the whole diff at one go.
 */
export const READS_PER_BATCH = 64;

export interface FindInFilesReaders {
  downloads: Pick<RevisionDownloads, 'read'>;
  copies: Pick<WorkspaceCopies, 'learnHeld'>;
}

export interface FindInFilesRun {
  /** Stops it: the person stopped it, started another, or closed the window. What's downloading still lands in the session's downloads. */
  signal: AbortSignal;
  /** The files matched in a batch, and how far the search went; after every batch, with or without matches. */
  onFound: (found: FileMatches[], progress: FindInFilesProgress) => void;
  /** The most lines kept: `MAX_FOUND_LINES`, a few in a test. */
  maxLines?: number;
}

/**
 * Searches the versions of `request.entries` the request asks for (`searchPlan`), batch after batch. A version that
 * can't be read (purged, gone, a failed download) or that isn't text (binary, past `MAX_TEXT_BYTES`) counts as
 * unread and the search goes on. Resolves with how it ended; never rejects for a file.
 */
export async function findInFiles(place: Place, request: FindInFilesRequest, readers: FindInFilesReaders, run: FindInFilesRun): Promise<FindInFilesOutcome> {
  const plan = request.query === '' ? [] : searchPlan(request.entries, request.sides, fileTypesOf(request.fileTypes));
  const progress: FindInFilesProgress = { total: plan.length, searched: 0, unread: 0, lines: 0 };
  const maxLines = run.maxLines ?? MAX_FOUND_LINES;
  const ended = (stopped: boolean, capped = false): FindInFilesOutcome => ({ progress: { ...progress }, stopped, capped });
  if (plan.length === 0) return ended(false);

  if (place.kind === 'workspace') await readers.copies.learnHeld(place.workspacePath, plan.map((read) => read.diskPath));
  const batches = batchesOf(plan);
  let next: Promise<Buffer | null>[] | null = askBatch(place, batches[0]!, readers);
  for (let i = 0; i < batches.length; i++) {
    if (run.signal.aborted) return ended(true);
    const reads: Promise<Buffer | null>[] = next!;
    next = i + 1 < batches.length ? askBatch(place, batches[i + 1]!, readers) : null;
    const found: FileMatches[] = [];
    for (const [j, revision] of batches[i]!.entries()) {
      const bytes = await untilAborted(reads[j]!, run.signal);
      if (run.signal.aborted) return ended(true);
      progress.searched++;
      const text = bytes === null ? null : textOf(bytes);
      if (text === null) {
        progress.unread++;
        continue;
      }
      const matched = lineMatches(text, request.query, request.options, revision.side, maxLines - progress.lines);
      if (matched.lines.length > 0) addLines(found, revision.path, matched.lines);
      progress.lines += matched.lines.length;
      if (progress.lines >= maxLines) {
        run.onFound(found, { ...progress });
        return ended(false, true);
      }
    }
    run.onFound(found, { ...progress });
  }
  return ended(false);
}

function batchesOf(plan: readonly SearchedRevision[]): SearchedRevision[][] {
  const batches: SearchedRevision[][] = [];
  for (let i = 0; i < plan.length; i += READS_PER_BATCH) batches.push(plan.slice(i, i + READS_PER_BATCH));
  return batches;
}

/**
 * Asks for every version of the batch at once, so `RevisionDownloads` downloads those the disk hasn't in one `cm cat`.
 * A version that can't be read is null.
 */
function askBatch(place: Place, batch: readonly SearchedRevision[], { downloads }: FindInFilesReaders): Promise<Buffer | null>[] {
  return batch.map((read) => downloads.read(place, { path: read.diskPath, revision: read.revision, hash: null, size: -1 }).catch(() => null));
}

/** The bytes as text, as the diff reads them (`toFileContent`); null for a binary or one too large to diff. */
function textOf(bytes: Buffer): string | null {
  if (bytes.length > MAX_TEXT_BYTES || looksBinary(bytes)) return null;
  return bytes.toString('utf8');
}

/** Adds a version's lines to its file's, the file's two versions told together. */
function addLines(found: FileMatches[], path: string, lines: LineMatch[]): void {
  const file = found.find((one) => one.path === path);
  if (file) file.lines.push(...lines);
  else found.push({ path, lines });
}

/** The promise's value, or null as soon as the signal aborts. */
function untilAborted<T>(promise: Promise<T>, signal: AbortSignal): Promise<T | null> {
  if (signal.aborted) return Promise.resolve(null);
  return new Promise((resolve) => {
    const aborted = (): void => resolve(null);
    signal.addEventListener('abort', aborted, { once: true });
    void promise.then((value) => {
      signal.removeEventListener('abort', aborted);
      resolve(value);
    });
  });
}
