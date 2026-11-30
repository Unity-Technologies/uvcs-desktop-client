import { describe, expect, it } from 'vitest';
import type { DiffEntry } from '@shared/domain/diff';
import type { FileMatches, LineMatch } from '@shared/domain/findInFiles';
import { CUT_PAST, filesShown, findResultRows, lineNumberDigits, firstResultKey, lineNumbersOf, searchTextOfSelection, focusedLinesOf, lineMarker, lineParts, LEAD_BEFORE_MATCH, resultKeyAction, type FindResultRow } from './findResultRows';

const match = (overrides: Partial<LineMatch> = {}): LineMatch => ({ side: 'after', line: 1, text: 'speed', cutBefore: false, cutAfter: false, ranges: [{ start: 0, end: 5 }], ...overrides });
const PLAYER: DiffEntry = { status: 'changed', path: 'src/Player.cs', itemType: 'file', baseRevisionId: 1, revisionId: 2, repository: 'game@local' };
const FILES: FileMatches[] = [
  { path: 'src/Player.cs', lines: [match({ side: 'before', line: 3, only: true }), match({ line: 4 })], bothVersions: true },
  { path: 'src/Gone.cs', lines: [match({ line: 9 })], bothVersions: false },
];
const entryOf = (path: string) => (path === PLAYER.path ? PLAYER : undefined);
const shape = (rows: FindResultRow[]) => rows.map((row) => (row.kind === 'file' ? `file ${row.path} ${row.count}${row.folded ? ' folded' : ''}` : `  ${row.match.side} ${row.match.line} ${row.marker ?? '-'}`));

describe('findResultRows', () => {
  it('lists each file, then its lines with their marks', () => {
    expect(shape(findResultRows(FILES, new Set(), entryOf))).toEqual(['file src/Player.cs 2', '  before 3 removed', '  after 4 -', 'file src/Gone.cs 1', '  after 9 -']);
  });

  it("hides a folded file's lines, keeping its count", () => {
    expect(shape(findResultRows(FILES, new Set(['src/Player.cs']), entryOf))).toEqual(['file src/Player.cs 2 folded', 'file src/Gone.cs 1', '  after 9 -']);
  });

  it("names each file's diff entry, for its icon and status", () => {
    const [player, , , gone] = findResultRows(FILES, new Set(), entryOf);
    expect(player).toMatchObject({ entry: PLAYER });
    expect(gone).toMatchObject({ entry: undefined });
  });

  it('keys every row apart, a line by its file, version and number', () => {
    const keys = findResultRows([{ path: 'a.cs', lines: [match({ side: 'before', line: 1, only: true }), match({ side: 'after', line: 1, only: true })], bothVersions: true }], new Set(), () => undefined).map((row) => row.key);
    expect(new Set(keys).size).toBe(3);
  });
});

describe('lineMarker', () => {
  it('marks a line as the diff marks it: removed, added or unchanged; nothing when one version was searched', () => {
    expect(lineMarker(match({ side: 'before', only: true }))).toBe('removed');
    expect(lineMarker(match({ side: 'after', only: true }))).toBe('added');
    expect(lineMarker(match({ side: 'after', inBoth: true }))).toBe('unchanged');
    expect(lineMarker(match({ side: 'after' }))).toBeNull();
    expect(lineMarker(match({ side: 'before' }))).toBeNull();
  });
});

describe('focusedLinesOf', () => {
  it("opens the diff on the line, on its version's side", () => {
    expect(focusedLinesOf(match({ side: 'before', line: 7 }))).toEqual({ side: 'old', first: 7, last: 7 });
    expect(focusedLinesOf(match({ side: 'after', line: 8 }))).toEqual({ side: 'new', first: 8, last: 8 });
  });
});

describe('resultKeyAction', () => {
  const [file, line] = findResultRows(FILES, new Set(), entryOf);
  const [foldedFile] = findResultRows(FILES, new Set(['src/Player.cs']), entryOf);

  it('folds a file with ←, and unfolds it with →', () => {
    expect(resultKeyAction(file!, 'ArrowLeft')).toEqual({ kind: 'fold', path: 'src/Player.cs', folded: true });
    expect(resultKeyAction(foldedFile!, 'ArrowRight')).toEqual({ kind: 'fold', path: 'src/Player.cs', folded: false });
    expect(resultKeyAction(foldedFile!, 'ArrowLeft')).toBeNull();
    expect(resultKeyAction(file!, 'ArrowRight')).toBeNull();
  });

  it("goes from a line up to its file with ←, and leaves every other key to the list", () => {
    expect(resultKeyAction(line!, 'ArrowLeft')).toEqual({ kind: 'select', key: file!.key });
    expect(resultKeyAction(line!, 'ArrowDown')).toBeNull();
  });
});

describe('lineParts', () => {
  it('sets the matches apart', () => {
    expect(lineParts({ text: 'speed = maxSpeed;', ranges: [{ start: 0, end: 5 }, { start: 11, end: 16 }], cutBefore: false, cutAfter: false })).toEqual([
      { text: 'speed', matched: true },
      { text: ' = max', matched: false },
      { text: 'Speed', matched: true },
      { text: ';', matched: false },
    ]);
  });

  it('keeps the start of a line whose match is near it', () => {
    const text = `${'x'.repeat(CUT_PAST)}speed`;
    expect(lineParts({ text, ranges: [{ start: CUT_PAST, end: CUT_PAST + 5 }], cutBefore: false, cutAfter: false })[0]).toEqual({ text: 'x'.repeat(CUT_PAST), matched: false });
  });

  it('starts a little before a match far into the line, saying it was cut', () => {
    const text = `${'x'.repeat(100)}speed`;
    const parts = lineParts({ text, ranges: [{ start: 100, end: 105 }], cutBefore: false, cutAfter: false });
    expect(parts[0]).toEqual({ text: '…', matched: false });
    expect(parts[1]!.text).toHaveLength(LEAD_BEFORE_MATCH);
    expect(parts[2]).toEqual({ text: 'speed', matched: true });
  });

  it('says where the main process cut the line', () => {
    expect(lineParts({ text: 'speed', ranges: [{ start: 0, end: 5 }], cutBefore: true, cutAfter: true }).map((part) => part.text)).toEqual(['…', 'speed', '…']);
  });
});

describe('firstResultKey', () => {
  it('goes to the first line found, else the first file, else nowhere', () => {
    const rows = findResultRows(FILES, new Set(), entryOf);
    expect(firstResultKey(rows)).toBe(rows[1]!.key);
    const folded = findResultRows(FILES, new Set(['src/Player.cs', 'src/Gone.cs']), entryOf);
    expect(firstResultKey(folded)).toBe(folded[0]!.key);
    expect(firstResultKey([])).toBeNull();
  });
});


describe('searchTextOfSelection', () => {
  it('searches a selection on one line as it is', () => {
    expect(searchTextOfSelection('List<ClientDiff> diffs')).toBe('List<ClientDiff> diffs');
    expect(searchTextOfSelection(' speed ')).toBe(' speed ');
  });

  it('searches nothing for no selection, only spaces, or several lines', () => {
    expect(searchTextOfSelection(null)).toBeNull();
    expect(searchTextOfSelection('   ')).toBeNull();
    expect(searchTextOfSelection('a\nb')).toBeNull();
    expect(searchTextOfSelection('a\r\n')).toBeNull();
  });
});

describe('lineNumbersOf', () => {
  it("gives a line its number in each version when both were read, as a unified diff's two columns do", () => {
    expect(lineNumbersOf(match({ side: 'after', line: 21, inBoth: true, beforeLine: 23 }), true)).toEqual({ columns: 2, before: 23, after: 21 });
    expect(lineNumbersOf(match({ side: 'before', line: 130, only: true }), true)).toEqual({ columns: 2, before: 130, after: null });
    expect(lineNumbersOf(match({ side: 'after', line: 28, only: true }), true)).toEqual({ columns: 2, before: null, after: 28 });
  });

  it('gives its one number when one version was read: an added or deleted file, a search of one version', () => {
    expect(lineNumbersOf(match({ side: 'after', line: 33, only: true }), false)).toEqual({ columns: 1, line: 33 });
    expect(lineNumbersOf(match({ side: 'before', line: 4 }), false)).toEqual({ columns: 1, line: 4 });
  });
});

describe('lineNumberDigits', () => {
  it('is the widest line number of the files shown, folded or not, in either version', () => {
    expect(lineNumberDigits([{ path: 'a.cs', lines: [match({ line: 9 }), match({ side: 'after', line: 20, inBoth: true, beforeLine: 1234 })], bothVersions: true }])).toBe(4);
  });

  it('is one with no lines', () => {
    expect(lineNumberDigits([])).toBe(1);
  });
});

describe('followsAbove', () => {
  const rowsOf = (...lines: LineMatch[]) => findResultRows([{ path: 'a.cs', lines, bothVersions: true }], new Set(), () => undefined).flatMap((row) => (row.kind === 'line' ? [row.followsAbove] : []));

  it('joins a line to the one above when it comes right after it, in the same version, marked alike', () => {
    expect(rowsOf(match({ side: 'before', line: 27, only: true }), match({ side: 'before', line: 28, only: true }))).toEqual([false, true]);
    expect(rowsOf(match({ line: 5, inBoth: true, beforeLine: 7 }), match({ line: 6, inBoth: true, beforeLine: 8 }))).toEqual([false, true]);
  });

  it('joins unmarked lines next to each other too, of either version', () => {
    expect(rowsOf(match({ line: 4 }), match({ line: 5 }))).toEqual([false, true]);
    expect(rowsOf(match({ side: 'before', line: 4 }), match({ side: 'before', line: 5 }))).toEqual([false, true]);
  });

  it('keeps apart lines far apart, of other versions, marked otherwise, or apart in the version before', () => {
    expect(rowsOf(match({ line: 22, only: true }), match({ line: 42, only: true }))).toEqual([false, false]);
    expect(rowsOf(match({ side: 'before', line: 30, only: true }), match({ side: 'after', line: 31, only: true }))).toEqual([false, false]);
    expect(rowsOf(match({ line: 5, only: true }), match({ line: 6, inBoth: true, beforeLine: 9 }))).toEqual([false, false]);
    expect(rowsOf(match({ line: 5, inBoth: true, beforeLine: 7 }), match({ line: 6, inBoth: true, beforeLine: 20 }))).toEqual([false, false]);
  });
});

describe('filesShown', () => {
  const files: FileMatches[] = [
    { path: 'changed.cs', lines: [match({ side: 'before', line: 3, only: true }), match({ side: 'after', line: 4, inBoth: true, beforeLine: 5 }), match({ side: 'after', line: 9, only: true })], bothVersions: true },
    { path: 'added.cs', lines: [match({ side: 'after', line: 1, only: true })], bothVersions: false },
  ];
  const shape = (shown: FileMatches[]) => shown.map(({ path, lines }) => `${path}: ${lines.map(({ side, line }) => `${side} ${line}`).join(', ')}`);

  it('shows every line found for both versions', () => {
    expect(filesShown(files, 'both')).toEqual(files);
  });

  it('shows the lines in the version before: removed, or in both; a file with none goes', () => {
    expect(shape(filesShown(files, 'before'))).toEqual(['changed.cs: before 3, after 4']);
  });

  it('shows the lines in the version after: added, or in both', () => {
    expect(shape(filesShown(files, 'after'))).toEqual(['changed.cs: after 4, after 9', 'added.cs: after 1']);
  });
});
