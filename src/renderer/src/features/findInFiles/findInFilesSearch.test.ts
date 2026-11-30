import { describe, expect, it } from 'vitest';
import type { FileMatches, FindInFilesOutcome, FindInFilesProgress, FindInFilesRequest, LineMatch } from '@shared/domain/findInFiles';
import type { FindText } from '../diff/viewer/codeFind';
import {
  asYouTypeStep,
  findInFilesStatus,
  INVALID_PATTERN,
  MATCHER_FAILED,
  nextFindInFilesSearch,
  pauseRepeats,
  resultsOnScreen,
  SEARCH_ON_ENTER,
  TOO_SLOW_FILES,
  TOO_SLOW_PATTERN,
  sameSearch,
  searchedShare,
  typedQuery,
  type FindInFilesAction,
  type FindInFilesSearch,
} from './findInFilesSearch';

const line = (side: LineMatch['side'], number: number): LineMatch => ({ side, line: number, text: 'speed', cutBefore: false, cutAfter: false, ranges: [{ start: 0, end: 5 }] });
const progress = (searched: number, total: number, lines = 0, unread = 0): FindInFilesProgress => ({ total, searched, unread, lines });
const file = (path: string, ...lines: LineMatch[]): FileMatches => ({ path, lines, bothVersions: true });
const text = (query: string): FindText => ({ query, options: { matchCase: false, wholeWord: false, regex: false } });

function run(...actions: FindInFilesAction[]): FindInFilesSearch {
  return actions.reduce(nextFindInFilesSearch, { kind: 'idle' } as FindInFilesSearch);
}

describe('nextFindInFilesSearch', () => {
  it('adds each batch to what was found, a file found again gaining its lines', () => {
    const search = run(
      { kind: 'started', searchId: 's1', text: text('speed') },
      { kind: 'found', searchId: 's1', found: [file('a.cs', line('before', 1))], progress: progress(64, 128, 1) },
      { kind: 'found', searchId: 's1', found: [file('a.cs', line('after', 2)), file('b.cs', line('after', 9))], progress: progress(128, 128, 3) },
    );

    expect(search).toMatchObject({ kind: 'searching', files: [file('a.cs', line('before', 1), line('after', 2)), file('b.cs', line('after', 9))], progress: progress(128, 128, 3) });
  });

  it('ends as done, or stopped, with the last progress', () => {
    const started: FindInFilesAction = { kind: 'started', searchId: 's1', text: text('speed') };
    expect(run(started, { kind: 'ended', searchId: 's1', outcome: { progress: progress(4, 4), stopped: false, capped: true, fitsInDownloads: true } })).toMatchObject({ kind: 'done', capped: true, progress: progress(4, 4) });
    expect(run(started, { kind: 'ended', searchId: 's1', outcome: { progress: progress(1, 4), stopped: true, capped: false, fitsInDownloads: true } })).toMatchObject({ kind: 'stopped' });
  });

  it("keeps a batch that comes after its search's end: a search done sent every batch before it answered, but the window may get the answer first", () => {
    const search = run(
      { kind: 'started', searchId: 's1', text: text('speed') },
      { kind: 'ended', searchId: 's1', outcome: { progress: progress(2, 2, 1), stopped: false, capped: false, fitsInDownloads: true } },
      { kind: 'found', searchId: 's1', found: [file('a.cs', line('after', 1))], progress: progress(2, 2, 1) },
    );

    expect(search).toMatchObject({ kind: 'done', files: [file('a.cs', line('after', 1))], progress: progress(2, 2, 1) });
  });

  it('drops what a search replaced sends, and what comes after it was stopped', () => {
    const search = run(
      { kind: 'started', searchId: 's1', text: text('a') },
      { kind: 'started', searchId: 's2', text: text('b') },
      { kind: 'found', searchId: 's1', found: [file('old.cs', line('after', 1))], progress: progress(1, 1, 1) },
      { kind: 'ended', searchId: 's2', outcome: { progress: progress(1, 1), stopped: true, capped: false, fitsInDownloads: true } },
      { kind: 'found', searchId: 's2', found: [file('late.cs', line('after', 1))], progress: progress(1, 1, 1) },
    );

    expect(search).toMatchObject({ kind: 'stopped', text: text('b'), files: [] });
  });

  it('fails with its message, keeping what it found', () => {
    const search = run({ kind: 'started', searchId: 's1', text: text('a') }, { kind: 'found', searchId: 's1', found: [file('a.cs', line('after', 1))], progress: progress(1, 2, 1) }, { kind: 'failed', searchId: 's1', message: 'Not signed in' });

    expect(search).toMatchObject({ kind: 'failed', message: 'Not signed in', files: [file('a.cs', line('after', 1))] });
  });
});

describe('searchedShare', () => {
  it('is how much of what it reads it searched', () => {
    expect(searchedShare(run({ kind: 'started', searchId: 's1', text: text('a') }, { kind: 'found', searchId: 's1', found: [], progress: progress(32, 128) }))).toBe(0.25);
  });

  it('is empty as it starts, and full once a search with nothing to read ended', () => {
    expect(searchedShare(run({ kind: 'started', searchId: 's1', text: text('a') }))).toBe(0);
    expect(searchedShare(run({ kind: 'started', searchId: 's1', text: text('a') }, { kind: 'ended', searchId: 's1', outcome: { progress: progress(0, 0), stopped: false, capped: false, fitsInDownloads: true } }))).toBe(1);
  });
});

describe('findInFilesStatus', () => {
  const started: FindInFilesAction = { kind: 'started', searchId: 's1', text: text('speed') };
  const found: FindInFilesAction = { kind: 'found', searchId: 's1', found: [file('a.cs', line('before', 1), line('after', 1)), file('b.cs', line('after', 3))], progress: progress(2, 4, 3) };
  const ended = (stopped: boolean, capped = false, unread = 0): FindInFilesAction => ({ kind: 'ended', searchId: 's1', outcome: { progress: progress(4, 4, 3, unread), stopped, capped, fitsInDownloads: true } });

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
    expect(findInFilesStatus(run(started, found, ended(false, false, 2)))?.note).toBe("Some files couldn't be searched");
    expect(findInFilesStatus(run(started, found, ended(false, true)))).toEqual({ text: '3+ lines in 2 files', note: 'Showing the first lines found' });
  });
});

describe('a search replacing another as one types', () => {
  const first = file('old.cs', line('after', 1));
  const before = run({ kind: 'started', searchId: 's1', text: text('spe') }, { kind: 'found', searchId: 's1', found: [first], progress: progress(1, 2, 1) });
  const replaced = nextFindInFilesSearch(before, { kind: 'started', searchId: 's2', text: text('speed') });

  it('keeps the results on screen until the new search finds its first line, never blanking them between two batches', () => {
    expect(resultsOnScreen(replaced).files).toEqual([first]);
    const emptyBatch = nextFindInFilesSearch(replaced, { kind: 'found', searchId: 's2', found: [], progress: progress(1, 2) });
    expect(resultsOnScreen(emptyBatch).files).toEqual([first]);
    const withLines = nextFindInFilesSearch(emptyBatch, { kind: 'found', searchId: 's2', found: [file('new.cs', line('after', 4))], progress: progress(2, 2, 1) });
    expect(resultsOnScreen(withLines).files).toEqual([file('new.cs', line('after', 4))]);
  });

  it('shows no results once the new search ends with none', () => {
    const ended = nextFindInFilesSearch(replaced, { kind: 'ended', searchId: 's2', outcome: { progress: progress(2, 2), stopped: false, capped: false, fitsInDownloads: true } });

    expect(resultsOnScreen(ended).files).toEqual([]);
    expect(findInFilesStatus(ended)?.text).toBe('No lines match “speed”');
  });

  it("says only “Searching…” while the results on screen are the search's before, never their count as the new one's", () => {
    expect(findInFilesStatus(replaced, resultsOnScreen(replaced).files)?.text).toBe('Searching…');
  });

  it('keeps the results of a search replaced several times before any found a line', () => {
    const again = nextFindInFilesSearch(replaced, { kind: 'started', searchId: 's3', text: text('speedy') });

    expect(resultsOnScreen(again).files).toEqual([first]);
  });

  it('keeps the text of the results on screen with them: a line selected marks what it was found with, not the text typed since', () => {
    expect(resultsOnScreen(replaced).text).toEqual(text('spe'));
    const found = nextFindInFilesSearch(replaced, { kind: 'found', searchId: 's2', found: [file('new.cs', line('after', 4))], progress: progress(2, 2, 1) });
    expect(resultsOnScreen(found).text).toEqual(text('speed'));
  });

  it('clears everything once the text is emptied', () => {
    expect(nextFindInFilesSearch(before, { kind: 'cleared' })).toEqual({ kind: 'idle' });
  });
});

describe('typedQuery', () => {
  const REGEX = { matchCase: false, wholeWord: false, regex: true };

  it('tells an empty field, a regular expression typed halfway and one to search', () => {
    expect(typedQuery('', REGEX)).toBe('empty');
    expect(typedQuery('(speed|', REGEX)).toBe('invalid');
    expect(typedQuery('(speed|turn)', REGEX)).toBe('valid');
    expect(typedQuery('(speed|', { ...REGEX, regex: false })).toBe('valid');
  });

  it('makes the status say so, whatever the search before found', () => {
    expect(findInFilesStatus({ kind: 'idle' }, [], 'invalid')).toEqual({ text: INVALID_PATTERN, note: null });
  });
});

describe('asYouTypeStep', () => {
  const fits = (fitsInDownloads: boolean) => run({ kind: 'started', searchId: 's1', text: text('a') }, { kind: 'ended', searchId: 's1', outcome: { progress: progress(1, 1), stopped: false, capped: false, fitsInDownloads } });

  it('clears an emptied field, holds a pattern typed halfway, and searches valid text once typing pauses', () => {
    expect(asYouTypeStep('empty', fits(true))).toBe('clear');
    expect(asYouTypeStep('invalid', fits(true))).toBe('hold');
    expect(asYouTypeStep('valid', fits(true))).toBe('searchOnPause');
    expect(asYouTypeStep('valid', { kind: 'idle' })).toBe('searchOnPause');
  });

  it('searches files past what the downloads keep on Enter only, saying so', () => {
    expect(asYouTypeStep('valid', fits(false))).toBe('hold');
    expect(findInFilesStatus(fits(false))?.note).toBe(SEARCH_ON_ENTER);
  });

  it('remembers it across the searches that follow, until one fits again', () => {
    const next = nextFindInFilesSearch(fits(false), { kind: 'started', searchId: 's2', text: text('b') });
    expect(asYouTypeStep('valid', next)).toBe('hold');
    const narrowed = nextFindInFilesSearch(next, { kind: 'ended', searchId: 's2', outcome: { progress: progress(1, 1), stopped: false, capped: false, fitsInDownloads: true } });
    expect(asYouTypeStep('valid', narrowed)).toBe('searchOnPause');
  });
});

describe('what Stop, a hold or a cleared field keep', () => {
  const first = file('old.cs', line('after', 1));
  const before = run({ kind: 'started', searchId: 's1', text: text('spe') }, { kind: 'found', searchId: 's1', found: [first], progress: progress(1, 2, 1) });
  const ended = (searchId: string, outcome: Partial<{ stopped: boolean; fitsInDownloads: boolean; unread: number }>): FindInFilesAction => ({
    kind: 'ended',
    searchId,
    outcome: { progress: progress(1, 2, 0, outcome.unread ?? 0), stopped: outcome.stopped ?? false, capped: false, fitsInDownloads: outcome.fitsInDownloads ?? true },
  });

  it('keeps the results on screen when the search replacing them is stopped before finding a line of its own', () => {
    const stopped = run({ kind: 'started', searchId: 's1', text: text('spe') }, { kind: 'found', searchId: 's1', found: [first], progress: progress(1, 2, 1) }, { kind: 'started', searchId: 's2', text: text('speed') }, ended('s2', { stopped: true }));

    expect(resultsOnScreen(stopped).files).toEqual([first]);
    expect(resultsOnScreen(nextFindInFilesSearch(before, ended('s1', { stopped: true }))).files).toEqual([first]);
  });

  it('remembers, after the field was emptied, that these files are too large to search as you type', () => {
    const tooLarge = nextFindInFilesSearch(before, ended('s1', { fitsInDownloads: false }));

    expect(asYouTypeStep('valid', nextFindInFilesSearch(tooLarge, { kind: 'cleared' }))).toBe('hold');
  });

  it('says to press Enter before any other note, and not while the search Enter started runs', () => {
    const tooLarge = nextFindInFilesSearch(before, ended('s1', { fitsInDownloads: false, unread: 2 }));

    expect(findInFilesStatus(tooLarge)?.note).toBe(SEARCH_ON_ENTER);
    expect(findInFilesStatus(nextFindInFilesSearch(tooLarge, { kind: 'started', searchId: 's2', text: text('speed') }))?.note).toBeNull();
  });

  it('says it in the plain words of the status line', () => {
    expect(SEARCH_ON_ENTER).toBe('Too much to search as you type. Press Enter to search.');
  });

  it('says why a search ended early: a pattern too slow, plain text too slow, a matcher that failed', () => {
    const endedBy = (why: 'tooSlow' | 'matcherFailed', regex = true) =>
      run(
        { kind: 'started', searchId: 's9', text: { query: 'a+', options: { matchCase: false, wholeWord: false, regex } } },
        { kind: 'ended', searchId: 's9', outcome: { progress: progress(1, 2), stopped: false, capped: false, fitsInDownloads: true, endedBy: why } },
      );

    expect(findInFilesStatus(endedBy('tooSlow'))).toEqual({ text: TOO_SLOW_PATTERN, note: null });
    expect(findInFilesStatus(endedBy('tooSlow', false))?.text).toBe(TOO_SLOW_FILES);
    expect(findInFilesStatus(endedBy('matcherFailed'))?.text).toBe(MATCHER_FAILED);
  });

  it('keeps the count of the lines a search listed before it ended early, and Press Enter first', () => {
    const ended = run(
      { kind: 'started', searchId: 's9', text: { query: 'a+', options: { matchCase: false, wholeWord: false, regex: true } } },
      { kind: 'found', searchId: 's9', found: [first], progress: progress(1, 2, 1) },
      { kind: 'ended', searchId: 's9', outcome: { progress: progress(1, 2, 1), stopped: false, capped: false, fitsInDownloads: true, endedBy: 'tooSlow' } },
    );
    expect(findInFilesStatus(ended)).toEqual({ text: '1 line in 1 file', note: TOO_SLOW_PATTERN });

    const tooLarge = run(
      { kind: 'started', searchId: 's9', text: text('a') },
      { kind: 'ended', searchId: 's9', outcome: { progress: progress(1, 2), stopped: false, capped: false, fitsInDownloads: false, endedBy: 'tooSlow' } },
    );
    expect(findInFilesStatus(tooLarge)?.note).toBe(SEARCH_ON_ENTER);
  });
});

describe('sameSearch', () => {
  const files = { kind: 'diff' as const, entries: [] };
  const request = (query: string, more: Partial<FindInFilesRequest> = {}): FindInFilesRequest => ({ query, options: text(query).options, fileTypes: '', files, ...more });

  it('tells a pause asking the search asked last (a letter typed and erased) from one asking another', () => {
    expect(sameSearch(request('speed'), request('speed'))).toBe(true);
    expect(sameSearch(null, request('speed'))).toBe(false);
    expect(sameSearch(request('speed'), request('speedy'))).toBe(false);
    expect(sameSearch(request('speed'), request('speed', { fileTypes: '.cs' }))).toBe(false);
    expect(sameSearch(request('speed'), request('speed', { options: { matchCase: true, wholeWord: false, regex: false } }))).toBe(false);
    expect(sameSearch(request('speed'), request('speed', { files: { kind: 'diff', entries: [] } }))).toBe(false);
  });
});

describe('the hold on searching as one types', () => {
  const outcome = (more: Partial<FindInFilesOutcome>): FindInFilesOutcome => ({ progress: progress(1, 2), stopped: false, capped: false, fitsInDownloads: true, ...more });
  const tooLarge = run({ kind: 'started', searchId: 's1', text: text('spe') }, { kind: 'ended', searchId: 's1', outcome: outcome({ fitsInDownloads: false }) });
  const enterAgain = (ended: FindInFilesOutcome) => nextFindInFilesSearch(nextFindInFilesSearch(tooLarge, { kind: 'started', searchId: 's2', text: text('speed') }), { kind: 'ended', searchId: 's2', outcome: ended });

  it('stays after a search that didn’t run to the end (stopped, capped, too slow), whatever it read', () => {
    for (const ended of [outcome({ stopped: true }), outcome({ capped: true }), outcome({ endedBy: 'tooSlow' })]) expect(asYouTypeStep('valid', enterAgain(ended))).toBe('hold');
  });

  it('goes once a search ran to the end within what the downloads keep', () => {
    expect(asYouTypeStep('valid', enterAgain(outcome({})))).toBe('searchOnPause');
  });
});

describe('pauseRepeats', () => {
  const files = { kind: 'diff' as const, entries: [] };
  const asked: FindInFilesRequest = { query: 'speed', options: text('speed').options, fileTypes: '', files };
  const started = run({ kind: 'started', searchId: 's1', text: text('speed') });
  const ended = (more: Partial<FindInFilesOutcome>) =>
    nextFindInFilesSearch(started, { kind: 'ended', searchId: 's1', outcome: { progress: progress(1, 1), stopped: false, capped: false, fitsInDownloads: true, ...more } });

  it('asks nothing again while the same search runs, or after it ran to its end', () => {
    expect(pauseRepeats(started, asked, asked)).toBe(true);
    expect(pauseRepeats(ended({}), asked, asked)).toBe(true);
  });

  it('asks again a search stopped, failed or ended early: typing retries it', () => {
    expect(pauseRepeats(ended({ stopped: true }), asked, asked)).toBe(false);
    expect(pauseRepeats(ended({ endedBy: 'matcherFailed' }), asked, asked)).toBe(false);
    expect(pauseRepeats(nextFindInFilesSearch(started, { kind: 'failed', searchId: 's1', message: 'Not signed in' }), asked, asked)).toBe(false);
  });

  it('asks another search, whatever the last one did', () => {
    expect(pauseRepeats(ended({}), asked, { ...asked, query: 'speedy' })).toBe(false);
  });
});

