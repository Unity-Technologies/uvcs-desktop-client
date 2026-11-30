import { describe, expect, it } from 'vitest';
import type { FindOptions } from '@shared/textSearch';
import { lineExcerpt, lineMatches, linesInBoth, MAX_EXCERPT } from './lineMatches';

const ANY_CASE: FindOptions = { matchCase: false, wholeWord: false, regex: false };

describe('lineMatches', () => {
  it('lists each matched line once, with every match in it marked', () => {
    const { lines } = lineMatches([{ side: 'after', text: 'speed = speed + 1;\nnothing\nmaxSpeed' }], 'speed', ANY_CASE);
    expect(lines).toEqual([
      { side: 'after', line: 1, text: 'speed = speed + 1;', cutBefore: false, cutAfter: false, ranges: [{ start: 0, end: 5 }, { start: 8, end: 13 }] },
      { side: 'after', line: 3, text: 'maxSpeed', cutBefore: false, cutAfter: false, ranges: [{ start: 3, end: 8 }] },
    ]);
  });

  it('counts lines as the diff shows them, whatever breaks them', () => {
    expect(lineMatches([{ side: 'before', text: 'a\r\nb\ra\na' }], 'a', ANY_CASE).lines.map(({ line }) => line)).toEqual([1, 3, 4]);
  });

  it('finds nothing in a file without the text', () => {
    expect(lineMatches([{ side: 'after', text: 'nothing here' }], 'speed', ANY_CASE)).toEqual({ lines: [], capped: false });
  });

  it('says when it stopped at its limit of matches', () => {
    expect(lineMatches([{ side: 'after', text: 'a a a' }], 'a', ANY_CASE, 2)).toEqual({ lines: [{ side: 'after', line: 1, text: 'a a a', cutBefore: false, cutAfter: false, ranges: [{ start: 0, end: 1 }, { start: 2, end: 3 }] }], capped: true });
  });
});

describe('lineMatches of both versions', () => {
  const BEFORE = 'using System;\nfloat speed = 1;\nint lives;';
  const AFTER = 'using System;\nint lives;\nfloat speed = 2;\nfloat maxSpeed;';
  const tell = (text: string, query: string) =>
    lineMatches(
      [
        { side: 'before', text: BEFORE },
        { side: 'after', text },
      ],
      query,
      ANY_CASE,
    ).lines.map(({ side, line, only, inBoth }) => `${side} ${line}${only ? ' only' : ''}${inBoth ? ' both' : ''}`);

  it('tells a line in both versions once, as the version after, wherever it moved', () => {
    expect(tell(AFTER, 'using')).toEqual(['after 1 both']);
    expect(tell(AFTER, 'lives')).toEqual(['after 2 both']);
  });

  it('tells the lines only in one version as such, the version before first', () => {
    expect(tell(AFTER, 'speed')).toEqual(['before 2 only', 'after 3 only', 'after 4 only']);
  });

  it("tells nothing as only in a version when the other couldn't be read", () => {
    expect(lineMatches([{ side: 'after', text: AFTER }], 'speed', ANY_CASE).lines.every((line) => line.only === undefined && line.inBoth === undefined)).toBe(true);
  });
});

describe('linesInBoth', () => {
  it('pairs a repeated line with as many repeats as the other version has, in order', () => {
    expect(linesInBoth(['}', 'a', '}', '}'], ['}', '}', 'b'])).toEqual([
      [true, false, true, false],
      [true, true, false],
    ]);
  });
});

describe('lineExcerpt', () => {
  it('leaves the indentation out, the marks moved with the text', () => {
    expect(lineExcerpt('\t    using System;', [{ line: 4, start: 5, end: 10 }], 'after')).toEqual({ side: 'after', line: 4, text: 'using System;', cutBefore: false, cutAfter: false, ranges: [{ start: 0, end: 5 }] });
  });

  it('keeps the whitespace a match stands on', () => {
    expect(lineExcerpt('   x', [{ line: 1, start: 1, end: 3 }], 'after').text).toBe('  x');
  });

  it('cuts a long line a little before its first match, saying it goes on both ways', () => {
    const line = `${'a'.repeat(1000)}needle${'b'.repeat(1000)}`;
    const excerpt = lineExcerpt(line, [{ line: 1, start: 1000, end: 1006 }], 'before');
    expect(excerpt.text).toHaveLength(MAX_EXCERPT);
    expect(excerpt.text.slice(excerpt.ranges[0]!.start, excerpt.ranges[0]!.end)).toBe('needle');
    expect([excerpt.cutBefore, excerpt.cutAfter]).toEqual([true, true]);
  });

  it('marks the matches the cut keeps, one it ends inside up to the cut', () => {
    const line = `needle${'x'.repeat(MAX_EXCERPT - 8)}needle needle${'y'.repeat(500)}`;
    const excerpt = lineExcerpt(line, [{ line: 1, start: 0, end: 6 }, { line: 1, start: MAX_EXCERPT - 2, end: MAX_EXCERPT + 4 }, { line: 1, start: MAX_EXCERPT + 5, end: MAX_EXCERPT + 11 }], 'after');
    expect(excerpt.ranges).toEqual([{ start: 0, end: 6 }, { start: MAX_EXCERPT - 2, end: MAX_EXCERPT }]);
    expect([excerpt.cutBefore, excerpt.cutAfter]).toEqual([false, true]);
  });
});
