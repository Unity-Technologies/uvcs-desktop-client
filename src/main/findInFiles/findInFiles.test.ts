import { describe, expect, it } from 'vitest';
import type { DiffEntry } from '@shared/domain/diff';
import type { FileMatches, FindInFilesProgress, FindInFilesRequest } from '@shared/domain/findInFiles';
import { repositoryPlace, workspacePlace, type Place } from '@shared/domain/place';
import type { RevisionFile } from '../files/WorkspaceCopies';
import { MAX_MATCHES } from '@shared/textSearch';
import type { WindowHolder } from '../unity/DownloadClaims';
import { inProcessMatcher, type LineMatcher } from './LineMatcher';
import { findInFiles, READS_PER_BATCH, type FindInFilesReaders } from './findInFiles';

const WORKSPACE = workspacePlace('/work/game');
const PAGE: WindowHolder = { kind: 'window', windowId: 1, generation: 0, scope: 'page' };
/** Who a search reads for, where it matches and what the downloads keep: a page, in the process, a gigabyte. */
const ENGINE = { holder: PAGE, matcher: inProcessMatcher, maxKeptBytes: 1024 ** 3 };

function changed(path: string, baseRevisionId: number, revisionId: number): DiffEntry {
  return { status: 'changed', path, itemType: 'file', baseRevisionId, revisionId, repository: 'game@local' };
}

function request(entries: DiffEntry[], overrides: Partial<FindInFilesRequest> = {}): FindInFilesRequest {
  return { query: 'speed', options: { matchCase: false, wholeWord: false, regex: false }, fileTypes: '', files: { kind: 'diff', entries }, ...overrides };
}

/**
 * Readers answering each revision id with its text (an `Error` where it can't be read), recording what was asked: the
 * revisions read, in the order asked, and the paths the workspace was asked about.
 */
function readers(texts: Record<number, string | Buffer | Error>) {
  const read: RevisionFile[] = [];
  const learned: string[][] = [];
  const readText = async (file: RevisionFile): Promise<Buffer> => {
    read.push(file);
    const text = texts[file.revision.revisionId];
    if (text === undefined || text instanceof Error) throw text ?? new Error('not found');
    return Buffer.isBuffer(text) ? text : Buffer.from(text);
  };
  const fake: FindInFilesReaders = {
    downloads: {
      read: (_place: Place, file: RevisionFile) => readText(file),
      readFrom: async (_place: Place, file: RevisionFile) => ({ bytes: await readText(file), fromDisk: false }),
      readSpec: async () => Promise.reject(new Error('no removed file in these searches')),
    },
    copies: { learnHeld: async (_workspacePath: string, paths: Iterable<string>) => void learned.push([...paths]), loadedRevisions: async () => new Map() },
    removed: { revisionsAt: async () => new Map() },
  };
  return { fake, read, learned };
}

function collect() {
  const sent: { found: FileMatches[]; progress: FindInFilesProgress }[] = [];
  return { sent, onFound: (found: FileMatches[], progress: FindInFilesProgress) => void sent.push({ found, progress }) };
}

describe('findInFiles', () => {
  it("sends each file's matched lines, both of its versions together, the one before first", async () => {
    const { fake } = readers({ 1: 'speed = 1;', 2: 'speed = 2;\nturnSpeed = 3;', 3: 'nothing', 4: 'nothing either' });
    const { sent, onFound } = collect();

    const outcome = await findInFiles(WORKSPACE, request([changed('Player.cs', 1, 2), changed('Enemy.cs', 3, 4)]), fake, { ...ENGINE, signal: new AbortController().signal, onFound });

    expect(sent).toHaveLength(1);
    expect(sent[0]!.found.map(({ path, lines }) => ({ path, lines: lines.map(({ side, line }) => `${side} ${line}`) }))).toEqual([{ path: 'Player.cs', lines: ['before 1', 'after 1', 'after 2'] }]);
    expect(outcome).toEqual({ progress: { total: 4, searched: 4, unread: 0, lines: 3 }, stopped: false, capped: false, fitsInDownloads: true });
  });

  it('asks the workspace once what it holds at every path read, where each version would be on its disk', async () => {
    const { fake, learned } = readers({ 1: '', 2: '' });
    const moved: DiffEntry = { ...changed('Hero.cs', 1, 2), status: 'moved', oldPath: 'Player.cs' };

    await findInFiles(WORKSPACE, request([moved]), fake, { ...ENGINE, signal: new AbortController().signal, onFound: () => undefined });

    expect(learned).toEqual([['Player.cs', 'Hero.cs']]);
  });

  it('asks no workspace in a repository explored without one', async () => {
    const { fake, learned, read } = readers({ 2: 'speed' });

    await findInFiles(repositoryPlace('game@local'), request([changed('a.cs', -1, 2)]), fake, { ...ENGINE, signal: new AbortController().signal, onFound: () => undefined });

    expect(learned).toEqual([]);
    expect(read).toHaveLength(1);
  });

  it("counts a version it can't read, or that isn't text, as unread, and goes on", async () => {
    const binary = Buffer.from([0x73, 0x70, 0x65, 0x65, 0x64, 0x00]);
    const { fake } = readers({ 1: new Error('purged'), 2: binary, 3: 'speed', 4: 'speed' });

    const outcome = await findInFiles(WORKSPACE, request([changed('a.cs', 1, 2), changed('b.cs', 3, 4)]), fake, { ...ENGINE, signal: new AbortController().signal, onFound: () => undefined });

    // b.cs's line is in both its versions: told once.
    expect(outcome.progress).toEqual({ total: 4, searched: 4, unread: 2, lines: 1 });
  });

  it('sends what it found batch by batch, asking the next batch before it searches one: at most two downloading', async () => {
    const entries = Array.from({ length: READS_PER_BATCH * 3 }, (_, i) => ({ ...changed(`f${i}.cs`, -1, i + 1), status: 'added' as const }));
    const texts = Object.fromEntries(entries.map((_, i) => [i + 1, 'speed']));
    const { fake, read } = readers(texts);
    const askedWhenSent: number[] = [];

    await findInFiles(WORKSPACE, request(entries), fake, { ...ENGINE, signal: new AbortController().signal, onFound: () => void askedWhenSent.push(read.length) });

    expect(askedWhenSent).toEqual([READS_PER_BATCH * 2, READS_PER_BATCH * 3, READS_PER_BATCH * 3]);
  });

  it('reads as many versions per batch as it is given, asking the next batch before it searches one', async () => {
    const entries = Array.from({ length: 5 }, (_, i) => ({ ...changed(`f${i}.cs`, -1, i + 1), status: 'added' as const }));
    const { fake, read } = readers(Object.fromEntries(entries.map((_, i) => [i + 1, 'speed'])));
    const askedWhenSent: number[] = [];

    await findInFiles(WORKSPACE, request(entries), fake, { ...ENGINE, readsPerBatch: 2, signal: new AbortController().signal, onFound: () => void askedWhenSent.push(read.length) });

    expect(askedWhenSent).toEqual([4, 5, 5]);
  });

  it("keeps a file's two versions in one batch, to tell its lines in both once", async () => {
    // Half a batch and one file more: the last file's versions would straddle two batches.
    const files = READS_PER_BATCH / 2 + 1;
    const entries = Array.from({ length: files }, (_, i) => changed(`f${i}.cs`, 1000 + i, 2000 + i));
    const texts = Object.fromEntries(entries.flatMap((_, i) => [[1000 + i, 'speed'], [2000 + i, 'speed']]));
    const { fake } = readers(texts);
    const { sent, onFound } = collect();

    await findInFiles(WORKSPACE, request(entries), fake, { ...ENGINE, signal: new AbortController().signal, onFound });

    expect(sent.map(({ found }) => found.length)).toEqual([files - 1, 1]);
    expect(sent.flatMap(({ found }) => found.flatMap(({ lines }) => lines.map(({ side }) => side)))).toEqual(Array(files).fill('after'));
  });

  it('stops at once when stopped: nothing more sent, no other batch asked', async () => {
    const entries = Array.from({ length: READS_PER_BATCH * 4 }, (_, i) => ({ ...changed(`f${i}.cs`, -1, i + 1), status: 'added' as const }));
    const { fake, read } = readers(Object.fromEntries(entries.map((_, i) => [i + 1, 'speed'])));
    const stop = new AbortController();
    const { sent, onFound } = collect();

    const outcome = await findInFiles(WORKSPACE, request(entries), fake, {
      ...ENGINE,
      signal: stop.signal,
      onFound: (found, progress) => {
        onFound(found, progress);
        stop.abort();
      },
    });

    expect(sent).toHaveLength(1);
    expect(read).toHaveLength(READS_PER_BATCH * 2);
    expect(outcome.stopped).toBe(true);
  });

  it('stops at its most lines, saying there are more', async () => {
    const { fake } = readers({ 1: 'speed\nspeed\nspeed', 2: 'speed' });
    const { sent, onFound } = collect();

    const outcome = await findInFiles(WORKSPACE, request([changed('a.cs', -1, 1), changed('b.cs', -1, 2)].map((entry) => ({ ...entry, status: 'added' as const }))), fake, {
      ...ENGINE,
      signal: new AbortController().signal,
      onFound,
      maxLines: 2,
    });

    expect(sent.flatMap(({ found }) => found.flatMap(({ lines }) => lines))).toHaveLength(2);
    expect(outcome).toMatchObject({ capped: true, stopped: false, progress: { lines: 2 } });
  });

  it('stops at a file with more matches than are read, saying it shows the first lines', async () => {
    const { fake } = readers({ 1: 'e'.repeat(MAX_MATCHES + 1), 2: 'e' });
    const entries = [changed('min.js', -1, 1), changed('b.cs', -1, 2)].map((entry) => ({ ...entry, status: 'added' as const }));

    const outcome = await findInFiles(WORKSPACE, request(entries, { query: 'e' }), fake, { ...ENGINE, signal: new AbortController().signal, onFound: () => undefined });

    expect(outcome).toMatchObject({ capped: true, progress: { searched: 1 } });
  });

  it('downloads nothing when stopped while the workspace is asked what it holds', async () => {
    const { fake, read } = readers({ 2: 'speed' });
    const stop = new AbortController();
    fake.copies.learnHeld = async () => stop.abort();

    const outcome = await findInFiles(WORKSPACE, request([changed('a.cs', -1, 2)]), fake, { ...ENGINE, signal: stop.signal, onFound: () => undefined });

    expect(read).toEqual([]);
    expect(outcome.stopped).toBe(true);
  });

  it('reads nothing for an empty query, or files with no text to search', async () => {
    const { fake, read } = readers({});
    const folder: DiffEntry = { ...changed('Assets', 1, 2), itemType: 'directory' };

    expect((await findInFiles(WORKSPACE, request([changed('a.cs', 1, 2)], { query: '' }), fake, { ...ENGINE, signal: new AbortController().signal, onFound: () => undefined })).progress.total).toBe(0);
    expect((await findInFiles(WORKSPACE, request([folder]), fake, { ...ENGINE, signal: new AbortController().signal, onFound: () => undefined })).progress.total).toBe(0);
    expect(read).toEqual([]);
  });

  it('ends at the first file whose matching took past its time, saying so: a pattern that slow is slow on every file', async () => {
    const { fake } = readers({ 1: 'speed', 2: 'aaaa', 3: 'speed' });
    const asked: string[] = [];
    const slowOnAaaa: LineMatcher = {
      match: async (request, signal) => (asked.push(request.versions[0]!.text), request.versions[0]!.text === 'aaaa' ? { kind: 'tooSlow' } : inProcessMatcher.match(request, signal)),
    };
    const files = [changed('a.cs', -1, 1), changed('b.cs', -1, 2), changed('c.cs', -1, 3)].map((entry) => ({ ...entry, status: 'added' as const }));
    const { sent, onFound } = collect();

    const outcome = await findInFiles(WORKSPACE, request(files), fake, { ...ENGINE, matcher: slowOnAaaa, signal: new AbortController().signal, onFound });

    expect(asked).toEqual(['speed', 'aaaa']);
    expect(sent.flatMap(({ found }) => found.map(({ path }) => path))).toEqual(['a.cs']);
    expect(outcome).toEqual({ progress: { total: 3, searched: 2, unread: 1, lines: 1 }, stopped: false, capped: false, fitsInDownloads: true, endedBy: 'tooSlow' });
  });

  it('ends at the first file the matcher failed on, saying so, never asking it for another', async () => {
    const { fake } = readers({ 1: 'speed', 2: 'speed' });
    let asked = 0;
    const failing: LineMatcher = { match: async () => (asked++, { kind: 'failed' }) };
    const files = [changed('a.cs', -1, 1), changed('b.cs', -1, 2)].map((entry) => ({ ...entry, status: 'added' as const }));

    const outcome = await findInFiles(WORKSPACE, request(files), fake, { ...ENGINE, matcher: failing, signal: new AbortController().signal, onFound: () => undefined });

    expect(asked).toBe(1);
    expect(outcome).toMatchObject({ stopped: false, endedBy: 'matcherFailed' });
  });

  it('ends stopped when a file’s matching is stopped', async () => {
    const { fake } = readers({ 1: 'speed' });
    const stop = new AbortController();
    const stopping: LineMatcher = { match: async () => (stop.abort(), { kind: 'stopped' }) };

    const outcome = await findInFiles(WORKSPACE, request([{ ...changed('a.cs', -1, 1), status: 'added' }]), fake, { ...ENGINE, matcher: stopping, signal: stop.signal, onFound: () => undefined });

    expect(outcome.stopped).toBe(true);
  });
});
