import { describe, expect, it } from 'vitest';
import type { DiffEntry } from '@shared/domain/diff';
import type { FileMatches, FindInFilesProgress, LineMatch } from '@shared/domain/findInFiles';
import { findInFilesStatus, nextFindInFilesSearch, searchableFileCount, searchedShare, searchesAgain, type FindInFilesAction, type FindInFilesSearch } from './findInFilesSearch';

const line = (side: LineMatch['side'], number: number): LineMatch => ({ side, line: number, text: 'speed', cutBefore: false, cutAfter: false, ranges: [{ start: 0, end: 5 }] });
const progress = (searched: number, total: number, lines = 0, unread = 0): FindInFilesProgress => ({ total, searched, unread, lines });
const file = (path: string, ...lines: LineMatch[]): FileMatches => ({ path, lines, bothVersions: true });

function run(...actions: FindInFilesAction[]): FindInFilesSearch {
  return actions.reduce(nextFindInFilesSearch, { kind: 'idle' } as FindInFilesSearch);
}

describe('nextFindInFilesSearch', () => {
  it('adds each batch to what was found, a file found again gaining its lines', () => {
    const search = run(
      { kind: 'started', searchId: 's1', query: 'speed' },
      { kind: 'found', searchId: 's1', found: [file('a.cs', line('before', 1))], progress: progress(64, 128, 1) },
      { kind: 'found', searchId: 's1', found: [file('a.cs', line('after', 2)), file('b.cs', line('after', 9))], progress: progress(128, 128, 3) },
    );

    expect(search).toMatchObject({ kind: 'searching', files: [file('a.cs', line('before', 1), line('after', 2)), file('b.cs', line('after', 9))], progress: progress(128, 128, 3) });
  });

  it('ends as done, or stopped, with the last progress', () => {
    const started: FindInFilesAction = { kind: 'started', searchId: 's1', query: 'speed' };
    expect(run(started, { kind: 'ended', searchId: 's1', outcome: { progress: progress(4, 4), stopped: false, capped: true } })).toMatchObject({ kind: 'done', capped: true, progress: progress(4, 4) });
    expect(run(started, { kind: 'ended', searchId: 's1', outcome: { progress: progress(1, 4), stopped: true, capped: false } })).toMatchObject({ kind: 'stopped' });
  });

  it("keeps a batch that comes after its search's end: a search done sent every batch before it answered, but the window may get the answer first", () => {
    const search = run(
      { kind: 'started', searchId: 's1', query: 'speed' },
      { kind: 'ended', searchId: 's1', outcome: { progress: progress(2, 2, 1), stopped: false, capped: false } },
      { kind: 'found', searchId: 's1', found: [file('a.cs', line('after', 1))], progress: progress(2, 2, 1) },
    );

    expect(search).toMatchObject({ kind: 'done', files: [file('a.cs', line('after', 1))], progress: progress(2, 2, 1) });
  });

  it('drops what a search replaced sends, and what comes after it was stopped', () => {
    const search = run(
      { kind: 'started', searchId: 's1', query: 'a' },
      { kind: 'started', searchId: 's2', query: 'b' },
      { kind: 'found', searchId: 's1', found: [file('old.cs', line('after', 1))], progress: progress(1, 1, 1) },
      { kind: 'ended', searchId: 's2', outcome: { progress: progress(1, 1), stopped: true, capped: false } },
      { kind: 'found', searchId: 's2', found: [file('late.cs', line('after', 1))], progress: progress(1, 1, 1) },
    );

    expect(search).toMatchObject({ kind: 'stopped', query: 'b', files: [] });
  });

  it('fails with its message, keeping what it found', () => {
    const search = run({ kind: 'started', searchId: 's1', query: 'a' }, { kind: 'found', searchId: 's1', found: [file('a.cs', line('after', 1))], progress: progress(1, 2, 1) }, { kind: 'failed', searchId: 's1', message: 'Not signed in' });

    expect(search).toMatchObject({ kind: 'failed', message: 'Not signed in', files: [file('a.cs', line('after', 1))] });
  });
});

describe('searchedShare', () => {
  it('is how much of what it reads it searched', () => {
    expect(searchedShare(run({ kind: 'started', searchId: 's1', query: 'a' }, { kind: 'found', searchId: 's1', found: [], progress: progress(32, 128) }))).toBe(0.25);
  });

  it('is empty as it starts, and full once a search with nothing to read ended', () => {
    expect(searchedShare(run({ kind: 'started', searchId: 's1', query: 'a' }))).toBe(0);
    expect(searchedShare(run({ kind: 'started', searchId: 's1', query: 'a' }, { kind: 'ended', searchId: 's1', outcome: { progress: progress(0, 0), stopped: false, capped: false } }))).toBe(1);
  });
});

describe('findInFilesStatus', () => {
  const started: FindInFilesAction = { kind: 'started', searchId: 's1', query: 'speed' };
  const found: FindInFilesAction = { kind: 'found', searchId: 's1', found: [file('a.cs', line('before', 1), line('after', 1)), file('b.cs', line('after', 3))], progress: progress(2, 4, 3) };
  const ended = (stopped: boolean, capped = false, unread = 0): FindInFilesAction => ({ kind: 'ended', searchId: 's1', outcome: { progress: progress(4, 4, 3, unread), stopped, capped } });

  it('says nothing before a search', () => {
    expect(findInFilesStatus({ kind: 'idle' })).toBeNull();
  });

  it('says what it found while searching, once done and once stopped', () => {
    expect(findInFilesStatus(run(started))?.text).toBe('Searching…');
    expect(findInFilesStatus(run(started, found))?.text).toBe('Searching… 3 lines in 2 files');
    expect(findInFilesStatus(run(started, found, ended(false)))?.text).toBe('3 lines in 2 files');
    expect(findInFilesStatus(run(started, found, ended(true)))?.text).toBe('Stopped · 3 lines in 2 files');
    expect(findInFilesStatus(run(started, ended(true)))?.text).toBe('Stopped');
  });

  it('says no line matched once a search found none', () => {
    expect(findInFilesStatus(run(started, ended(false)))).toEqual({ text: 'No lines match “speed”', note: null });
  });

  it("notes files it couldn't read, and that it shows only the first lines past its most", () => {
    expect(findInFilesStatus(run(started, found, ended(false, false, 2)))?.note).toBe("Some files couldn't be read");
    expect(findInFilesStatus(run(started, found, ended(false, true)))).toEqual({ text: '3+ lines in 2 files', note: 'Showing the first lines found' });
  });
});

describe('searchesAgain', () => {
  it('searches again on a changed option once a search ran, with text in the field', () => {
    const ran = run({ kind: 'started', searchId: 's1', query: 'speed' });
    expect(searchesAgain(ran, 'speed')).toBe(true);
    expect(searchesAgain(ran, 'turn')).toBe(true);
    expect(searchesAgain(ran, '')).toBe(false);
    expect(searchesAgain({ kind: 'idle' }, 'speed')).toBe(false);
  });
});

describe('searchableFileCount', () => {
  it('counts the text files a search reads, never folders, binaries, links or xlinks', () => {
    const entry = (itemType: DiffEntry['itemType']): DiffEntry => ({ status: 'changed', path: itemType, itemType, baseRevisionId: 1, revisionId: 2, repository: 'game@local' });
    expect(searchableFileCount((['file', 'file', 'binaryFile', 'directory', 'symlink', 'xlink'] as const).map(entry))).toBe(2);
  });
});
