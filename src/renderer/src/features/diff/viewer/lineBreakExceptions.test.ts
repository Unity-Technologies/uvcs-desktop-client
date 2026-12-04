import { describe, expect, it } from 'vitest';
import { exceptionsAfterEdits, lineBreakExceptions, textFingerprint, withLineBreaks, type LineBreakExceptions, type LineEdit } from './lineBreakExceptions';

/** The editor's text, every line ending with `eol`, and what it writes once given its exceptions. */
const written = (exceptions: LineBreakExceptions, lines: string[]) => withLineBreaks(lines.map((line) => `${line}${exceptions.eol}`).join(''), exceptions.eol, exceptions);
const edit = (startLine: number, endLine: number, insertedLineBreaks: LineEdit['insertedLineBreaks'] = []): LineEdit => ({ startLine, endLine, insertedLineBreaks });

describe('lineBreakExceptions', () => {
  it("keeps only the lines whose line break isn't the most common, whichever the first", () => {
    const exceptions = lineBreakExceptions('a\nb\r\nc\r\nd\r\n')!;
    expect(exceptions.eol).toBe('\n');
    expect(exceptions.normal).toBe('\r\n');
    expect([...exceptions.lines]).toEqual([[0, '\n']]);
  });

  it('takes LF as the most common on a tie, and none for a text of one kind of line break', () => {
    expect(lineBreakExceptions('a\r\nb\n')!.normal).toBe('\n');
    expect(lineBreakExceptions('a\r\nb\r\nc')).toBeNull();
    expect(lineBreakExceptions('')).toBeNull();
  });

  it('keeps as many entries as lines differ, whatever the length of the text', () => {
    const text = Array.from({ length: 10_000 }, (_, index) => (index % 1_000 === 0 ? `line ${index}\n` : `line ${index}\r\n`)).join('');
    expect(lineBreakExceptions(text)!.lines.size).toBe(10);
  });
});

describe('withLineBreaks', () => {
  const exceptions = lineBreakExceptions('a\r\nb\nc\r\n')!;

  it("writes each line's own line break, from the text the editor writes", () => {
    expect(written(exceptions, ['a', 'b', 'c'])).toBe('a\r\nb\nc\r\n');
  });

  it('writes a range from its first line', () => {
    expect(withLineBreaks('b\r\nc', '\r\n', exceptions, 1)).toBe('b\nc');
    expect(withLineBreaks('c', '\r\n', exceptions, 2)).toBe('c');
  });

  it("splits by the editor's own line break, which a file read anew may have changed", () => {
    expect(withLineBreaks('a\nb\nc\n', '\n', exceptions)).toBe('a\r\nb\nc\r\n');
  });
});

describe('exceptionsAfterEdits', () => {
  const MIXED = lineBreakExceptions('a\r\nb\nc\r\nd\nend\r\n')!;
  const after = (...edits: LineEdit[]) => [...exceptionsAfterEdits(MIXED, edits).lines].sort(([a], [b]) => a - b);

  it('keeps every line break where an edit stays within a line, the same exceptions shared', () => {
    expect(after(edit(1, 1))).toEqual([[1, '\n'], [3, '\n']]);
    expect(exceptionsAfterEdits(MIXED, [edit(1, 1), edit(3, 3)])).toBe(MIXED);
  });

  it("moves the line breaks after a line break typed, which takes the most common, the line's own ending what follows", () => {
    // `b` split in two: its first part ends with the line break typed, the second with `b`'s own.
    expect(after(edit(1, 1, [undefined]))).toEqual([[2, '\n'], [4, '\n']]);
  });

  it('gives two lines joined the second line break, and moves the rest back', () => {
    // `b` and `c` joined: what's left ends with `c`'s line break (the first, CRLF), and `d` moves up.
    expect(after(edit(1, 2))).toEqual([[2, '\n']]);
    // `a` and `b` joined: what's left ends with `b`'s.
    expect(after(edit(0, 1))).toEqual([[0, '\n'], [2, '\n']]);
  });

  it('gives lines put back their own line breaks', () => {
    expect(after(edit(2, 2, ['\n', '\r\n']))).toEqual([[1, '\n'], [2, '\n'], [5, '\n']]);
  });

  it('applies the edits of one change from the last, each by its lines before the change', () => {
    expect(after(edit(0, 0, [undefined]), edit(3, 3, [undefined]))).toEqual([[2, '\n'], [5, '\n']]);
  });
});

describe('textFingerprint', () => {
  it('tells texts apart, the same texts alike', () => {
    expect(textFingerprint('a\nb\n')).toBe(textFingerprint('a\nb\n'));
    expect(textFingerprint('a\nb\n')).not.toBe(textFingerprint('a\nc\n'));
    expect(textFingerprint('ab')).not.toBe(textFingerprint('ba'));
  });
});
