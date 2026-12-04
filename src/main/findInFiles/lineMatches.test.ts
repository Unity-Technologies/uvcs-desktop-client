import { describe, expect, it } from 'vitest';
import { MAX_MATCHES, type FindOptions } from '@shared/textSearch';
import { lineExcerpt, lineMatches, MAX_EXCERPT, pairedLines } from './lineMatches';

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

  it('tells at most its most lines, saying there were more', () => {
    const { lines, capped } = lineMatches([{ side: 'after', text: 'a\na\na' }], 'a', ANY_CASE, 2);
    expect([lines.map(({ line }) => line), capped]).toEqual([[1, 2], true]);
    expect(lineMatches([{ side: 'after', text: 'a\na' }], 'a', ANY_CASE, 2).capped).toBe(false);
  });

  it('reads both versions when one holds more matches than are read (a minified line), saying some were left', () => {
    const minified = 'e'.repeat(MAX_MATCHES + 1);
    const { lines, capped } = lineMatches(
      [
        { side: 'before', text: minified },
        { side: 'after', text: `new e\n${minified}` },
      ],
      'e',
      ANY_CASE,
    );
    expect(lines.map(({ side, line }) => `${side} ${line}`)).toEqual(['after 1', 'after 2']);
    expect(capped).toBe(true);
  });
});

const tell2 = (before: string, after: string, query: string) =>
  lineMatches(
    [
      { side: 'before', text: before },
      { side: 'after', text: after },
    ],
    query,
    ANY_CASE,
  ).lines.map(({ side, line, only, beforeLine }) => `${side} ${line}${only ? ' only' : ''}${beforeLine ? ` both, ${beforeLine} before` : ''}`);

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
    ).lines.map(({ side, line, only, beforeLine }) => `${side} ${line}${only ? ' only' : ''}${beforeLine ? ` both, ${beforeLine} before` : ''}`);

  it('tells a line in both versions once, as the version after, wherever it moved', () => {
    expect(tell(AFTER, 'using')).toEqual(['after 1 both, 1 before']);
    expect(tell(AFTER, 'lives')).toEqual(['after 2 both, 3 before']);
  });

  it('tells the lines only in one version as such', () => {
    expect(tell(AFTER, 'speed')).toEqual(['before 2 only', 'after 3 only', 'after 4 only']);
  });

  it('lists the lines as a unified diff does: a removed line ahead of the lines that followed it', () => {
    const before = 'a speed\nkeep speed\nold speed\nlast speed';
    const after = 'a speed\nnew speed\nkeep speed\nlast speed\nadded speed';
    expect(tell2(before, after, 'speed')).toEqual(['after 1 both, 1 before', 'after 2 only', 'after 3 both, 2 before', 'before 3 only', 'after 4 both, 4 before', 'after 5 only']);
  });

  it('lists a removed line past the last line in both at the end', () => {
    expect(tell2('keep x\ngone x', 'keep x', 'x')).toEqual(['after 1 both, 1 before', 'before 2 only']);
  });

  it('tells every line of a file only in one version (added, deleted) as only in it, as the diff paints it whole', () => {
    expect(lineMatches([{ side: 'after', text: 'speed\nspeed', onlyVersion: true }], 'speed', ANY_CASE).lines.map(({ only }) => only)).toEqual([true, true]);
  });

  it('tells every line of a file whose two sides are one revision (a move alone) as in both, at its number', () => {
    expect(lineMatches([{ side: 'after', text: 'a\nspeed', bothSides: true }], 'speed', ANY_CASE).lines.map(({ inBoth, beforeLine, line }) => [inBoth, beforeLine, line])).toEqual([[true, 2, 2]]);
  });

  it("tells nothing as only in a version when the other couldn't be read", () => {
    expect(lineMatches([{ side: 'after', text: AFTER }], 'speed', ANY_CASE).lines.every((line) => line.only === undefined && line.inBoth === undefined)).toBe(true);
  });
});

describe('pairedLines', () => {
  it('pairs a repeated line with the other version\'s repeats in order, and none past them', () => {
    expect(pairedLines(['}', 'a', '}', '}'], ['}', '}', 'b'])).toEqual({ afterOf: [0, null, 1, null], beforeOf: [0, 2, null], placeAfter: [0, 1, 1, 2] });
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
