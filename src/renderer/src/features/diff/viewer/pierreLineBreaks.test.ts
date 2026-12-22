import { DiffModel, normalizeLineBreaks } from '@pierre/diffs';
import { TextDocument } from '@pierre/diffs/edit';
import { describe, expect, it } from 'vitest';
import { lineDiff } from './lineDiff';
import { insertingLineBreaks, installPierreLineBreaks, textToType } from './pierreLineBreaks';
import { replacementEdits } from './replacementEdit';

installPierreLineBreaks();

/** Pierre's editor document of a file's text, as the viewer hands it (`textToType`). */
const documentOf = (text: string) => new TextDocument('file:///Mixed.cs', textToType(text));

/** Types `text` at a place, as one edit of the editor's. */
function typeAt(document: TextDocument, line: number, character: number, text: string): void {
  const at = { line, character };
  document.applyEdits([{ range: { start: at, end: at }, newText: document.normalizeEol(text) }], true, undefined, undefined, true);
}

const MIXED = 'a\r\nb\nc\r\nd\n';

describe('a document of a text mixing line breaks', () => {
  it('writes each line with its own line break, whole, line by line and by range', () => {
    const document = documentOf(MIXED);
    expect(document.getText()).toBe(MIXED);
    expect([0, 1, 2, 3].map((line) => document.getLineText(line, true))).toEqual(['a\r\n', 'b\n', 'c\r\n', 'd\n']);
    expect(document.getLineText(1)).toBe('b');
    expect(document.getText({ start: { line: 0, character: 0 }, end: { line: 2, character: 1 } })).toBe('a\r\nb\nc');
    expect(document.getText({ start: { line: 1, character: 0 }, end: { line: 1, character: 1 } })).toBe('b');
  });

  it('keeps the line breaks of the lines kept and of a line typed into', () => {
    const document = documentOf(MIXED);
    typeAt(document, 1, 1, 'X');
    expect(document.getText()).toBe('a\r\nbX\nc\r\nd\n');
  });

  it("gives a line break typed the file's most common line break, the line's own going on to the end of what follows it", () => {
    const document = documentOf('a\r\nb\nc\r\nd\r\n');
    typeAt(document, 1, 1, '\nnew');
    expect(document.getText()).toBe('a\r\nb\r\nnew\nc\r\nd\r\n');
  });

  it('splits a line typed into as an editor does: its own line break ends what follows the Enter', () => {
    const document = documentOf('a\r\nb\nc\r\nd\r\n');
    typeAt(document, 1, 1, ' // typed');
    typeAt(document, 1, 10, '\nint y;');
    expect(document.getText()).toBe('a\r\nb // typed\r\nint y;\nc\r\nd\r\n');
  });

  it('gives the lines an undo brings back the line breaks they had, and a redo the ones it takes away', () => {
    const document = documentOf(MIXED);
    document.applyEdits([{ range: { start: { line: 1, character: 0 }, end: { line: 3, character: 0 } }, newText: '' }], true, undefined, undefined, true);
    expect(document.getText()).toBe('a\r\nd\n');
    document.undo();
    expect(document.getText()).toBe(MIXED);
    document.redo();
    expect(document.getText()).toBe('a\r\nd\n');
  });

  it('gives the lines the app puts back (a discard) their own line breaks, and leaves the lines between alone', () => {
    const document = documentOf('a\r\nB\r\nc\nd\r\nE\r\n');
    const original = 'a\r\nb\nc\nd\r\ne\n';
    const edits = replacementEdits(document.getText(), original);
    insertingLineBreaks(
      edits.map((edit) => edit.newText),
      () => document.applyEdits(edits.map(({ range, newText }) => ({ range, newText: document.normalizeEol(newText) }))),
    );
    expect(document.getText()).toBe(original);
  });

  it('keeps them when typed into before it was first read', () => {
    const document = documentOf(MIXED);
    typeAt(document, 2, 0, '>');
    expect(document.getLineText(2, true)).toBe('>c\r\n');
    expect(document.getLineText(3, true)).toBe('d\n');
  });
});

describe('a document Pierre writes as it was', () => {
  it('writes a text of one kind of line break as Pierre does', () => {
    expect(documentOf('a\r\nb\r\n').getText()).toBe('a\r\nb\r\n');
    expect(documentOf('a\nb\n').getText()).toBe('a\nb\n');
  });

  it('forgets a mixed text once the same lines are handed with one kind of line break, as a file made LF on disk', () => {
    textToType('p\r\nq\n');
    expect(documentOf('p\nq\n').getText()).toBe('p\nq\n');
  });

  it("isn't taken for a mixed text of the same lines that starts with another line break", () => {
    textToType('m\r\nn\n');
    expect(new TextDocument('file:///Other.cs', 'm\nn\n').getText()).toBe('m\nn\n');
  });
});

describe("an edit session of a diff mixing line breaks", () => {
  it('starts from its lines as read, and leaves the diff it started from as it was', () => {
    const original = 'a\r\nb\nc\r\n';
    const modified = 'A\r\nb\nc\r\n';
    const input = lineDiff(original, modified, 'recognizeAll', 'Mixed.cs').meta;
    const lines = input.additionLines.slice();
    const model = DiffModel.startEditSession(input);
    expect(model.diff.additionLines).toEqual(['A\r\n', 'b\n', 'c\r\n']);
    expect(model.diff.hunks).toBe(input.hunks);
    const document = documentOf(modified);
    const at = { line: 1, character: 1 };
    const change = document.applyEdits([{ range: { start: at, end: at }, newText: 'X' }]);
    model.applyChange(change!, document);
    expect(model.diff.additionLines).toEqual(['A\r\n', 'bX\n', 'c\r\n']);
    expect(input.additionLines).toEqual(lines);
  });
});

/**
 * The file read anew while its document is open, as Pierre's editor takes it (`#applyExternalDocumentReplacement`):
 * the document takes the new text's first line break, then the new text in one edit when its lines differ.
 */
function readAnew(document: TextDocument, contents: string): void {
  textToType(contents);
  document.adoptLineEnding(contents);
  const text = normalizeLineBreaks(contents);
  const lastLine = document.lineCount - 1;
  const end = document.offsetAt({ line: lastLine, character: document.getLineLength(lastLine) });
  if (document.getTextSlice(0, end) !== text) document.applyResolvedEdits([{ start: 0, end, text }], true, undefined, undefined, true);
}

describe('a document whose file is read anew while it is open', () => {
  it('takes a text of the same lines made one kind of line break, its first line break the other one', () => {
    const document = documentOf('a\nb\r\nc\r\n');
    document.getText();
    readAnew(document, 'a\r\nb\r\nc\r\n');
    expect(document.getText()).toBe('a\r\nb\r\nc\r\n');
  });

  it('takes a text of the same lines made one kind of line break, its first line break the same', () => {
    const document = documentOf('a\r\nb\nc\r\n');
    document.getText();
    readAnew(document, 'a\r\nb\r\nc\r\n');
    expect(document.getText()).toBe('a\r\nb\r\nc\r\n');
  });

  it('takes another text mixing line breaks with its own line breaks', () => {
    const document = documentOf('a\r\nb\nc\r\n');
    document.getText();
    readAnew(document, 'a\r\nB\nc\r\nd\n');
    expect(document.getText()).toBe('a\r\nB\nc\r\nd\n');
  });

  it('takes a text mixing line breaks once read anew, its text of one kind before', () => {
    const document = documentOf('a\r\nb\r\n');
    document.getText();
    readAnew(document, 'a\r\nb\nc\r\n');
    expect(document.getText()).toBe('a\r\nb\nc\r\n');
  });
});
