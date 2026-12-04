// Find in files (docs/features/find-in-files.md): the text of a diff's files, or of the pending changes', searched in
// the main process, its matches sent to the window as each batch of files is searched. `cm` searches no content, so
// each version is read: from the workspace's disk where it holds it, else from what this session already downloaded,
// else downloaded with the rest of its batch in one `cm cat` (`RevisionDownloads`, which keeps it for the next search
// while the page or view that searched is open: `FindInFilesRun.holder`).

import type { FileMatches, FindInFilesOutcome, FindInFilesProgress, FindInFilesRequest } from '@shared/domain/findInFiles';
import { MAX_FOUND_LINES } from '@shared/domain/findInFiles';
import type { Place } from '@shared/domain/place';
import type { WindowHolder } from '../unity/DownloadClaims';
import { looksBinary, MAX_TEXT_BYTES } from '../files/fileContent';
import { diffSearch, type DiffSearchReaders } from './diffSearch';
import type { LineMatcher } from './LineMatcher';
import type { ReadVersion } from './lineMatches';
import { pendingChangesSearch, type PendingChangesSearchReaders } from './pendingChangesSearch';
import { fileTypesOf, type SearchedVersion } from './searchPlan';
import type { VersionBytes, VersionsSearch } from './versionsSearch';

/**
 * The versions read as one batch: as many as one `cm cat` downloads (`RevisionDownloads`' `MAX_BATCH_BYTES` of
 * revisions of unknown size), whose matches are sent together. The next batch is asked as this one is searched, so at
 * most two `cm cat`s of a search run at once and the server is never asked for the whole diff at one go.
 */
export const READS_PER_BATCH = 64;

export type FindInFilesReaders = DiffSearchReaders & PendingChangesSearchReaders;

export interface FindInFilesRun {
  /** Stops it: the person stopped it, started another, or closed the window. What's downloading still lands in the session's downloads. */
  signal: AbortSignal;
  /** The files matched in a batch, and how far the search went; after every batch, with or without matches. */
  onFound: (found: FileMatches[], progress: FindInFilesProgress) => void;
  /** The most lines kept: `MAX_FOUND_LINES`, a few in a test. */
  maxLines?: number;
  /** The versions read per batch: `READS_PER_BATCH`, a few in a test, which then crosses batches with a few files. */
  readsPerBatch?: number;
  /** Who it reads for: the window's page or Changes, which hold what it downloads for their next searches. */
  holder: WindowHolder;
  /** Where each file is matched: a worker thread (`WorkerLineMatcher`), the process in tests. */
  matcher: LineMatcher;
  /** The most bytes of downloads the session keeps (`RevisionDownloads.maxKeptBytes`): past it, `fitsInDownloads` is false. */
  maxKeptBytes: number;
}

/**
 * Searches the files the request names (`request.files`): a diff's (`diffSearch`), or the workspace's pending changes
 * (`pendingChangesSearch`). Resolves with how it ended; never rejects for a file.
 */
export async function findInFiles(place: Place, request: FindInFilesRequest, readers: FindInFilesReaders, run: FindInFilesRun): Promise<FindInFilesOutcome> {
  const fileTypes = fileTypesOf(request.fileTypes);
  if (request.files.kind === 'pendingChanges') return searchVersions(pendingChangesSearch(place, request.files.changes, fileTypes, readers, run.holder, request.onPause === true), request, run);
  return searchVersions(diffSearch(place, request.files.entries, fileTypes, readers, run.holder), request, run);
}

/**
 * Searches the search's versions batch after batch, once what they need is asked (`prepare`). A version that can't be
 * read (purged, gone, a failed download) or that isn't text (binary, past `MAX_TEXT_BYTES`) counts as unread and the
 * search goes on, but for one only reading tells (`textUnknown`), which is passed over. A file whose matching took
 * past its time (`MATCH_BUDGET_MS`), or that the matcher failed on, ends the search, saying why (`endedBy`).
 */
async function searchVersions<V extends SearchedVersion>(search: VersionsSearch<V>, request: FindInFilesRequest, run: FindInFilesRun): Promise<FindInFilesOutcome> {
  const plan = request.query === '' ? [] : search.plan;
  const progress: FindInFilesProgress = { total: plan.length, searched: 0, unread: 0, lines: 0 };
  const maxLines = run.maxLines ?? MAX_FOUND_LINES;
  let downloadedBytes = 0;
  const ended = (stopped: boolean, capped = false, endedBy?: FindInFilesOutcome['endedBy']): FindInFilesOutcome => ({
    progress: { ...progress },
    stopped,
    capped,
    fitsInDownloads: downloadedBytes <= run.maxKeptBytes,
    ...(endedBy && { endedBy }),
  });
  if (plan.length === 0) return ended(false);

  await search.prepare();
  // Stopped while the workspace was asked: no batch is downloaded for it.
  if (run.signal.aborted) return ended(true);
  const batches = batchesOf(plan, run.readsPerBatch ?? READS_PER_BATCH);
  let next: Promise<VersionBytes>[] | null = search.readBatch(batches[0]!.flat());
  for (let i = 0; i < batches.length; i++) {
    if (run.signal.aborted) return ended(true);
    const reads: Promise<VersionBytes>[] = next!;
    next = i + 1 < batches.length ? search.readBatch(batches[i + 1]!.flat()) : null;
    const found: FileMatches[] = [];
    let asked = 0;
    for (const file of batches[i]!) {
      const versions: ReadVersion[] = [];
      for (const version of file) {
        const bytes = await untilAborted(reads[asked++]!, run.signal);
        if (run.signal.aborted) return ended(true);
        progress.searched++;
        if (Buffer.isBuffer(bytes) && search.isDownloaded(version)) downloadedBytes += bytes.length;
        const read = textOf(bytes ?? 'unreadable');
        if (read.kind === 'text') versions.push({ side: version.side, text: read.text, ...(version.onlyVersion && { onlyVersion: true as const }), ...(version.bothSides && { bothSides: true as const }) });
        else if (read.kind === 'unreadable' || !version.textUnknown) progress.unread++;
      }
      // Nothing to match: no round trip to the worker.
      if (versions.length === 0) continue;
      const matched = await run.matcher.match({ versions, query: request.query, options: request.options, maxLines: maxLines - progress.lines }, run.signal);
      if (matched.kind === 'stopped') return ended(true);
      // A file past its time ends the search: the pattern would take as long on every other. A matcher that failed
      // is asked for nothing more.
      if (matched.kind !== 'matched') {
        progress.unread += versions.length;
        run.onFound(found, { ...progress });
        return ended(false, false, matched.kind === 'tooSlow' ? 'tooSlow' : 'matcherFailed');
      }
      if (matched.lines.length > 0) found.push({ path: file[0]!.path, lines: matched.lines, bothVersions: versions.length === 2 || file[0]!.bothSides === true });
      progress.lines += matched.lines.length;
      // Past the most lines, or past the most matches a version is read for: it shows the first ones and says so.
      if (matched.capped || progress.lines >= maxLines) {
        run.onFound(found, { ...progress });
        return ended(false, true);
      }
    }
    run.onFound(found, { ...progress });
  }
  return ended(false);
}

/**
 * The plan in batches of about `readsPerBatch` versions, a file's versions always in the same batch, grouped: its
 * matches are told once both are read (`lineMatches`).
 */
function batchesOf<V extends SearchedVersion>(plan: readonly V[], readsPerBatch: number): V[][][] {
  const batches: V[][][] = [];
  let batch: V[][] = [];
  let reads = 0;
  for (const revision of plan) {
    const last = batch.at(-1);
    if (last?.[0]!.path === revision.path) {
      last.push(revision);
      reads++;
      continue;
    }
    if (reads >= readsPerBatch) {
      batches.push(batch);
      batch = [];
      reads = 0;
    }
    batch.push([revision]);
    reads++;
  }
  if (batch.length > 0) batches.push(batch);
  return batches;
}

/** The bytes as text, as the diff reads them (`toFileContent`); `notText` for a binary or one too large to diff. */
function textOf(bytes: VersionBytes): { kind: 'text'; text: string } | { kind: 'unreadable' | 'notText' } {
  if (typeof bytes === 'string') return { kind: bytes };
  if (bytes.length > MAX_TEXT_BYTES || looksBinary(bytes)) return { kind: 'notText' };
  return { kind: 'text', text: bytes.toString('utf8') };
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
