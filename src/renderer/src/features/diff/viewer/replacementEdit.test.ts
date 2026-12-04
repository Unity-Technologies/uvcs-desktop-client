import { describe, expect, it } from 'vitest';
import { replacementEdits, type TextReplacement } from './replacementEdit';

/** Applies the edits the way the editor does, as one change: positions count lines and characters before each line break, in the text before it. */
function apply(text: string, edits: TextReplacement[]): string {
  const lineStarts = [0, ...[...text.matchAll(/\n/g)].map((match) => match.index + 1)];
  const offset = ({ line, character }: { line: number; character: number }): number => lineStarts[line]! + character;
  return [...edits].reverse().reduce((result, { range, newText }) => result.slice(0, offset(range.start)) + newText + result.slice(offset(range.end)), text);
}

const cases: [string, string, string][] = [
  ['a line changed in the middle', 'one\ntwo\nthree\n', 'one\n2\nthree\n'],
  ['lines added', 'one\nthree\n', 'one\ntwo\nthree\n'],
  ['lines removed', 'one\ntwo\nthree\n', 'one\nthree\n'],
  ['a line added at the end', 'one\n', 'one\ntwo\n'],
  ['the last line, without a line break', 'one\ntwo', 'one\n2'],
  ['a line break added at the end', 'one\ntwo', 'one\ntwo\n'],
  ['everything', 'one\n', 'two\n'],
  ['from nothing', '', 'one\n'],
  ['to nothing', 'one\ntwo\n', ''],
  ['CRLF lines', 'one\r\ntwo\r\nthree\r\n', 'one\r\n2\r\nthree\r\n'],
  ['repeated lines', 'a\na\na\n', 'a\na\n'],
  ['two runs of lines apart', 'one\ntwo\nthree\nfour\nfive\n', 'one\n2\nthree\nfour\n5\n'],
  ['a line break changed', 'one\r\ntwo\nthree\r\n', 'one\r\ntwo\r\nthree\r\n'],
];

describe('replacementEdits', () => {
  it.each(cases)('turns one text into the other: %s', (_, before, after) => {
    expect(apply(before, replacementEdits(before, after))).toBe(after);
  });

  it('replaces only the lines that differ', () => {
    expect(replacementEdits('one\ntwo\nthree\n', 'one\n2\nthree\n')).toEqual([
      { range: { start: { line: 1, character: 0 }, end: { line: 2, character: 0 } }, newText: '2\n' },
    ]);
  });

  it('leaves the lines between two runs that differ out of every edit', () => {
    expect(replacementEdits('one\ntwo\nthree\nfour\nfive\n', 'one\n2\nthree\nfour\n5\n')).toEqual([
      { range: { start: { line: 1, character: 0 }, end: { line: 2, character: 0 } }, newText: '2\n' },
      { range: { start: { line: 4, character: 0 }, end: { line: 5, character: 0 } }, newText: '5\n' },
    ]);
  });

  it('has nothing to do for equal texts', () => {
    expect(replacementEdits('same\n', 'same\n')).toEqual([]);
  });
});
