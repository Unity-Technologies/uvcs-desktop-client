import { describe, expect, it } from 'vitest';
import type { FindOptions } from '@shared/textSearch';
import { lineExcerpt, lineMatches, MAX_EXCERPT } from './lineMatches';

const ANY_CASE: FindOptions = { matchCase: false, wholeWord: false, regex: false };

describe('lineMatches', () => {
  it('lists each matched line once, with every match in it marked', () => {
    const { lines } = lineMatches('speed = speed + 1;\nnothing\nmaxSpeed', 'speed', ANY_CASE, 'after');
    expect(lines).toEqual([
      { side: 'after', line: 1, text: 'speed = speed + 1;', cutBefore: false, cutAfter: false, ranges: [{ start: 0, end: 5 }, { start: 8, end: 13 }] },
      { side: 'after', line: 3, text: 'maxSpeed', cutBefore: false, cutAfter: false, ranges: [{ start: 3, end: 8 }] },
    ]);
  });

  it('counts lines as the diff shows them, whatever breaks them', () => {
    expect(lineMatches('a\r\nb\ra\na', 'a', ANY_CASE, 'before').lines.map(({ line }) => line)).toEqual([1, 3, 4]);
  });

  it('finds nothing in a file without the text', () => {
    expect(lineMatches('nothing here', 'speed', ANY_CASE, 'after')).toEqual({ lines: [], capped: false });
  });

  it('says when it stopped at its limit of matches', () => {
    expect(lineMatches('a a a', 'a', ANY_CASE, 'after', 2)).toEqual({ lines: [{ side: 'after', line: 1, text: 'a a a', cutBefore: false, cutAfter: false, ranges: [{ start: 0, end: 1 }, { start: 2, end: 3 }] }], capped: true });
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
