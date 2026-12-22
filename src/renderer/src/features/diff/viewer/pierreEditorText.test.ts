import { TextDocument } from '@pierre/diffs/edit';
import { describe, expect, it } from 'vitest';
import { shownText } from '../../../lib/lineBreaks';
import { unsavedAfterEdit } from './fileBuffer';

/**
 * What a file typed into in Pierre's editor saves: the editor's text (`TextDocument.getText`, what `onEditChange`
 * hands the viewer) in the file's own line breaks (`unsavedAfterEdit`). Edits go in as the editor puts them in: a
 * paste or a typed line break through `normalizeEol`, then `applyEdits`.
 */
function typedInto(saved: string, line: number, character: number, typed: string): string | null {
  const document = new TextDocument('file:///file.cs', shownText(saved));
  const at = { line, character };
  document.applyEdits([{ range: { start: at, end: at }, newText: document.normalizeEol(typed) }]);
  return unsavedAfterEdit(document.getText(), saved);
}

describe("what the editor's text saves", () => {
  it('keeps a LF file LF and a CRLF file CRLF, whatever the line breaks pasted', () => {
    expect(typedInto('one\ntwo\n', 1, 0, 'x\r\ny\rz\n')).toBe('one\nx\ny\nz\ntwo\n');
    expect(typedInto('one\r\ntwo\r\n', 1, 0, 'x\ny\rz\r\n')).toBe('one\r\nx\r\ny\r\nz\r\ntwo\r\n');
  });

  it('keeps a file of lone CRs one', () => {
    expect(typedInto('one\rtwo\r', 1, 3, '!')).toBe('one\rtwo!\r');
    expect(typedInto('one\rtwo\r', 1, 0, 'new\n')).toBe('one\rnew\rtwo\r');
  });

  it('keeps each line of a file mixing CRLF and LF its own line break, typed into or not', () => {
    const saved = 'a\r\nb\nc\r\nd\ne\r\n';
    expect(typedInto(saved, 1, 1, 'X')).toBe('a\r\nbX\nc\r\nd\ne\r\n');
    expect(typedInto(saved, 3, 0, 'Y')).toBe('a\r\nb\nc\r\nYd\ne\r\n');
  });

  it('keeps the lines of a mixed file not typed into as they were when a line is added', () => {
    const lines = typedInto('a\r\nb\nc\r\nd\n', 2, 1, '\n')!.split(/(?<=\n)/);
    expect(lines).toHaveLength(5);
    expect([lines[0], lines[1], lines[4]]).toEqual(['a\r\n', 'b\n', 'd\n']);
    expect(lines.slice(2, 4).map((line) => line.replace(/\r?\n$/, ''))).toEqual(['c', '']);
  });

  it('saves nothing once the text is typed back to what was saved', () => {
    const saved = 'a\r\nb\nc\r\n';
    const document = new TextDocument('file:///file.cs', saved);
    const at = { line: 1, character: 1 };
    document.applyEdits([{ range: { start: at, end: at }, newText: 'X' }]);
    document.applyEdits([{ range: { start: at, end: { line: 1, character: 2 } }, newText: '' }]);
    expect(unsavedAfterEdit(document.getText(), saved)).toBeNull();
  });
});
