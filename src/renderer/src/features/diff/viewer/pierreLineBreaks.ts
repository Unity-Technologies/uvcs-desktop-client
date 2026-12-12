import { DiffModel, normalizeLineBreaks, type FileDiffMetadata, type StartSessionOptions } from '@pierre/diffs';
import { TextDocument, type TextDocumentChange } from '@pierre/diffs/edit';
import { lineBreakOf, mixesLineBreaks, shownText, splitLines, type LineBreak } from '../../../lib/lineBreaks';
import { exceptionsAfterEdits, lineBreakExceptions, textFingerprint, withLineBreaks, type LineBreakExceptions, type LineEdit } from './lineBreakExceptions';

/**
 * Makes Pierre's editor keep each line's own line break in a file mixing CRLF and LF, as code editors do. Pierre
 * (1.7.2) keeps one line break per document, the file's first (`eol`): its `TextDocument` writes it on every line
 * (`getText`, `getLineText(line, true)`), and an edit session starts from the diff's new lines rewritten that way
 * (`DiffModel.startEditSession`, `uniformLineEndings`). Under a comparison method that counts line endings, every line
 * ending with another one then showed as changed, though nothing changed on disk.
 *
 * A document of a text the viewer handed Pierre (`textToType`) keeps the lines whose line break isn't the file's most
 * common (`lineBreakExceptions`), and writes them back wherever its text is read: Pierre's diff of the text typed into reads
 * its lines through it, and so do what the editor hands the viewer (`onEditChange`) and copies. Each edit moves them
 * as an editor's text moves (`exceptionsAfterEdits`, from the edits Pierre reports in its change); an undo or redo
 * takes the document back to a version it had, and its lines get back the line breaks they had then. A file read anew
 * while its document is open gives it its line breaks again (`adoptLineEnding`). Nothing of the text is kept but the
 * exceptions, one set a version that moved lines, and the text last written, as Pierre keeps its own. An edit
 * session starts from the diff's lines as they were read.
 * A text of one kind of line break is left to Pierre: it writes it back as it was.
 * `pierreLineBreaks.test.ts` and `pierreTyping.test.ts` fail when an update moves what this relies on.
 */
export function installPierreLineBreaks(): void {
  if (installed) return;
  installed = true;
  const document = TextDocument.prototype as unknown as TrackedDocument;
  const { getText, getLineText, applyEdits, applyResolvedEdits, undo, redo, adoptLineEnding } = document;

  /** The document's own line breaks: told by its text the first time it's read or changed. */
  const trackedOf = (self: TrackedDocument): Tracked | null => {
    let tracked = TRACKED.get(self);
    if (tracked === undefined) {
      const remembered = REMEMBERED.size === 0 ? undefined : REMEMBERED.get(textFingerprint(normalizeLineBreaks(getText.call(self))));
      // Pierre's document keeps the file's first line break (`eol`): the text it was made of starts with the same one.
      tracked = remembered !== undefined && remembered.eol === self.eol ? { exceptions: remembered, versions: new Map() } : null;
      if (tracked) keepVersion(tracked, self.version);
      TRACKED.set(self, tracked);
    }
    return tracked;
  };

  document.getText = function (this: TrackedDocument, range?: TextRange, ...rest: unknown[]): string {
    const tracked = trackedOf(this);
    if (tracked?.written !== undefined && range === undefined) return tracked.written;
    const text = getText.call(this, range, ...rest);
    if (!tracked) return text;
    const written = withLineBreaks(text, this.eol, tracked.exceptions, range === undefined ? 0 : Math.max(range.start.line, 0));
    // Read at every keystroke (what the editor hands the viewer): written once until the text changes, as Pierre does.
    if (range === undefined) tracked.written = written;
    return written;
  };

  document.getLineText = function (this: TrackedDocument, line: number, includeLineBreak?: boolean, ...rest: unknown[]): string {
    const text = getLineText.call(this, line, includeLineBreak, ...rest);
    const tracked = includeLineBreak === true ? trackedOf(this) : null;
    if (!tracked || !text.endsWith(this.eol)) return text;
    return text.slice(0, -this.eol.length) + (tracked.exceptions.lines.get(line) ?? tracked.exceptions.normal);
  };

  // The file read anew while its document is open (`#applyExternalDocumentReplacement`): the document takes the new
  // text's line breaks, and the edit that may follow, putting the new text in whole, puts in those line breaks.
  document.adoptLineEnding = function (this: TrackedDocument, text: string, ...rest: unknown[]): unknown {
    const result = adoptLineEnding.call(this, text, ...rest);
    const exceptions = lineBreakExceptions(shownText(text));
    const tracked: Tracked | null = exceptions ? { exceptions, versions: new Map(), readAnew: textFingerprint(normalizeLineBreaks(text)) } : null;
    TRACKED.set(this, tracked);
    if (tracked) keepVersion(tracked, this.version);
    return result;
  };

  // An edit moves the exceptions as it moves the text, and the document's new version keeps them.
  const edited = (original: (...args: unknown[]) => TextDocumentChange | undefined) =>
    function (this: TrackedDocument, ...args: unknown[]): TextDocumentChange | undefined {
      const tracked = trackedOf(this);
      const change = original.apply(this, args);
      if (tracked) tracked.written = undefined;
      if (tracked && change) {
        // The edit putting a file read anew in whole leaves the line breaks it was read with (`adoptLineEnding`).
        const readAnew = tracked.readAnew !== undefined && tracked.readAnew === textFingerprint(normalizeLineBreaks(getText.call(this)));
        if (!readAnew) tracked.exceptions = exceptionsAfterEdits(tracked.exceptions, change.changes.map((edit, index) => lineEditOf(edit, INSERTING?.[index])));
        keepVersion(tracked, this.version);
      }
      if (tracked) tracked.readAnew = undefined;
      return change;
    };
  document.applyEdits = edited(applyEdits);
  document.applyResolvedEdits = edited(applyResolvedEdits);

  // An undo or redo takes the document back to a version it had, with the line breaks it had then.
  const travelled = (original: (...args: unknown[]) => [TextDocumentChange, ...unknown[]] | undefined) =>
    function (this: TrackedDocument, ...args: unknown[]): [TextDocumentChange, ...unknown[]] | undefined {
      const tracked = trackedOf(this);
      const result = original.apply(this, args);
      if (tracked) tracked.written = undefined;
      if (tracked && result) {
        tracked.exceptions = tracked.versions.get(this.version) ?? exceptionsAfterEdits(tracked.exceptions, result[0].changes.map((edit) => lineEditOf(edit)));
        keepVersion(tracked, this.version);
      }
      return result;
    };
  document.undo = travelled(undo);
  document.redo = travelled(redo);

  const model = DiffModel as unknown as SessionModel;
  const startEditSession = model.startEditSession;
  model.startEditSession = function (this: unknown, inputDiff: FileDiffMetadata, options?: StartSessionOptions, ...rest: unknown[]): DiffModel {
    const started = startEditSession.call(this, inputDiff, options, ...rest);
    const { diff } = started;
    // A session resuming a draft takes the draft's lines; any other starts from the lines read, line breaks and all, a
    // document resumed on them (an editor attached again) too.
    const input = inputDiff.additionLines.join('');
    const fromInput = options?.snapshot == null && (options?.document == null || options.document.contents === input);
    if (fromInput && diff.additionLines !== inputDiff.additionLines && mixesLineBreaks(input)) {
      Object.assign(diff, {
        additionLines: inputDiff.additionLines,
        additionCharacterCount: inputDiff.additionCharacterCount,
        hunks: inputDiff.hunks,
        splitLineCount: inputDiff.splitLineCount,
        unifiedLineCount: inputDiff.unifiedLineCount,
        editSessionDirty: inputDiff.editSessionDirty,
      });
      SHARED_LINES.set(started, inputDiff.additionLines);
    }
    return started;
  };

  const prototype = DiffModel.prototype as unknown as { applyChange(this: DiffModel, ...args: unknown[]): unknown };
  const applyChange = prototype.applyChange;
  prototype.applyChange = function (this: DiffModel, ...args: unknown[]): unknown {
    // The lines are the input diff's, shared: Pierre writes the lines typed into in place, so it writes into a copy.
    if (this.diff.additionLines === SHARED_LINES.get(this)) this.diff.additionLines = this.diff.additionLines.slice();
    return applyChange.apply(this, args);
  };
}

/**
 * The text Pierre's editor is handed for `text`, a file's text to type into: lone CRs shown as LFs (`shownText`), its
 * line breaks remembered so the editor's document keeps each line's own (`rememberLineBreaks`).
 */
export function textToType(text: string): string {
  const shown = shownText(text);
  rememberLineBreaks(shown);
  return shown;
}

/**
 * The viewer hands Pierre `text` to type into: its document keeps each line's own line break when the text mixes
 * them. Texts are told apart by a fingerprint of their text with LFs only, which the document holds, and the last
 * handed wins: a text of one kind of line break forgets a mixed one of the same lines, so a file whose line breaks
 * were made one kind on disk is never given its old ones back to a document made of them. The last few are kept, of
 * each its exceptions only; once one has been, every document made after pays one fingerprint of its text when first
 * read.
 */
export function rememberLineBreaks(text: string): void {
  const key = textFingerprint(normalizeLineBreaks(text));
  REMEMBERED.delete(key);
  const exceptions = mixesLineBreaks(text) ? lineBreakExceptions(text) : null;
  if (!exceptions) return;
  REMEMBERED.set(key, exceptions);
  if (REMEMBERED.size > MAX_REMEMBERED) REMEMBERED.delete(REMEMBERED.keys().next().value!);
}

/**
 * Applies edits of the app's own (`apply`) whose texts (`texts`, one an edit, in document order) carry the line breaks
 * their lines have: a discard puts back the original's lines, each with its own. Pierre puts every line break in as a
 * LF, so its change doesn't say which; here the document takes them from these texts.
 */
export function insertingLineBreaks<T>(texts: readonly string[], apply: () => T): T {
  INSERTING = texts;
  try {
    return apply();
  } finally {
    INSERTING = null;
  }
}

/** The texts of the edits `insertingLineBreaks` applies, while it applies them. */
let INSERTING: readonly string[] | null = null;

/**
 * The lines an edit Pierre reports replaced (its range, before the change) and the line breaks it put in: the ones
 * `inserted` has, the text it was given with its own line breaks, else the text's most common (typed or pasted).
 */
function lineEditOf({ range, text }: TextDocumentChange['changes'][number], inserted?: string): LineEdit {
  const count = text.split('\n').length - 1;
  const own = inserted === undefined ? [] : splitLines(inserted).map(lineBreakOf).filter((lineBreak): lineBreak is LineBreak => lineBreak !== '');
  const insertedLineBreaks = Array.from({ length: count }, (_, index) => (own.length === count ? own[index] : undefined));
  return { startLine: range.start.line, endLine: range.end.line, insertedLineBreaks };
}

function keepVersion(tracked: Tracked, version: number): void {
  tracked.versions.delete(version);
  tracked.versions.set(version, tracked.exceptions);
  if (tracked.versions.size > MAX_VERSIONS) tracked.versions.delete(tracked.versions.keys().next().value!);
}

let installed = false;

/** Texts a diff may be typed into at once: the diff's, the whole-file editor's, a merge's hand-editing, and a spare. */
const MAX_REMEMBERED = 4;
const REMEMBERED = new Map<string, LineBreakExceptions>();

/**
 * Versions an undo or redo goes back to with their own line breaks. Pierre keeps 100 undo steps, typing a whole line
 * coalesced in one, so a version a keystroke: typing within lines shares one set of exceptions, so the many kept cost
 * little. Past them, an undo gives the lines it brings back the file's most common line break.
 */
const MAX_VERSIONS = 10_000;

interface Tracked {
  exceptions: LineBreakExceptions;
  /** The exceptions at each version the document had, for an undo or redo to go back to. */
  versions: Map<number, LineBreakExceptions>;
  /** The fingerprint of a file read anew, until the edit putting it in whole (or any other) is applied. */
  readAnew?: string;
  /** The document's whole text as last written, until it changes. */
  written?: string;
}

/** Each document read or changed, with its own line breaks, or null for one Pierre writes as it was. */
const TRACKED = new WeakMap<TrackedDocument, Tracked | null>();
/** The input diff's lines an edit session started from, which Pierre would otherwise write into. */
const SHARED_LINES = new WeakMap<DiffModel, string[]>();

interface TextRange {
  start: { line: number; character: number };
  end: { line: number; character: number };
}

/** The document's members this reaches: all public. */
interface TrackedDocument {
  readonly eol: string;
  readonly version: number;
  getText(range?: TextRange, ...rest: unknown[]): string;
  getLineText(line: number, includeLineBreak?: boolean, ...rest: unknown[]): string;
  adoptLineEnding(text: string, ...rest: unknown[]): unknown;
  applyEdits(...args: unknown[]): TextDocumentChange | undefined;
  applyResolvedEdits(...args: unknown[]): TextDocumentChange | undefined;
  undo(...args: unknown[]): [TextDocumentChange, ...unknown[]] | undefined;
  redo(...args: unknown[]): [TextDocumentChange, ...unknown[]] | undefined;
}

interface SessionModel {
  startEditSession(inputDiff: FileDiffMetadata, options?: StartSessionOptions, ...rest: unknown[]): DiffModel;
}
