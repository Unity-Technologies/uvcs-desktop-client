import { DiffModel, lineEndingOf, normalizeLineBreaks, type FileDiffMetadata, type StartSessionOptions } from '@pierre/diffs';
import { TextDocument } from '@pierre/diffs/edit';
import { diskText, lineBreakOf, mixesLineBreaks, shownText, splitLines } from '../../../lib/lineBreaks';

/**
 * Makes Pierre's editor keep each line's own line break in a file mixing CRLF and LF, as code editors do. Pierre
 * (1.7.2) keeps one line break per document, the file's first: its `TextDocument` stores every line break as a LF and
 * writes the first one back on every line (`getText`, `getLineText(line, true)`), and an edit session starts from the
 * diff's new lines rewritten that way (`DiffModel.startEditSession`, `uniformLineEndings`). Under a comparison method
 * that counts line endings, every line ending with the other one then showed as changed, though nothing changed on disk.
 *
 * Here a document of a text the viewer handed Pierre (`rememberLineBreaks`) writes each line with its own line break:
 * the lines kept and the lines typed into keep theirs, new lines take the file's most common one (`diskText`'s rules),
 * worked out again after every edit, undo or redo, when the text is next read. Pierre's diff of the text typed
 * into reads its lines through the document, so it compares them as they'll be saved; what the editor hands the viewer
 * (`onEditChange`) and copies are the same text. An edit session starts from the diff's lines as they were read.
 * A text with one kind of line break is left to Pierre: it writes it back as it was.
 * `pierreLineBreaks.test.ts` and `pierreTyping.test.ts` fail when an update moves what this relies on.
 */
export function installPierreLineBreaks(): void {
  if (installed) return;
  installed = true;
  const document = TextDocument.prototype as unknown as TrackedDocument;
  const { getText, getLineText } = document;

  /** The document's own line breaks, worked out again when it changed since they were last read. */
  const linesOf = (self: TrackedDocument): Tracked | null => {
    let tracked = TRACKED.get(self);
    if (tracked === undefined) {
      const remembered = REMEMBERED.size === 0 ? undefined : REMEMBERED.get(normalizeLineBreaks(getText.call(self)));
      // Pierre's document keeps the file's first line break (`eol`): the text it was made of starts with the same one.
      const own = remembered !== undefined && lineEndingOf(remembered) === self.eol;
      tracked = own ? { text: remembered, lines: splitLines(remembered), stale: false, versions: new Map() } : null;
      if (tracked) rememberVersion(tracked, self.version);
      TRACKED.set(self, tracked);
    }
    if (tracked?.stale) {
      // Pierre's text, every line ending with its one line break: kept lines are told by their text. An undo or redo
      // takes the document back to a version it had (`version`), and its lines get back the line breaks they had then.
      const text = getText.call(self);
      const before = tracked.versions.get(self.version);
      tracked.text = before !== undefined && normalizeLineBreaks(before) === normalizeLineBreaks(text) ? before : diskText(text, tracked.text);
      tracked.lines = splitLines(tracked.text);
      tracked.stale = false;
      rememberVersion(tracked, self.version);
    }
    return tracked;
  };

  document.getText = function (this: TrackedDocument, range?: TextRange): string {
    const tracked = linesOf(this);
    if (!tracked) return getText.call(this, range);
    if (range === undefined) return tracked.text;
    // Pierre's text of the range, each line break its one; a line's text never holds one (lone CRs are LFs inside).
    const pieces = getText.call(this, range).split(this.eol);
    const first = Math.min(Math.max(range.start.line, 0), tracked.lines.length - 1);
    return pieces.map((piece, index) => (index < pieces.length - 1 ? piece + (lineBreakOf(tracked.lines[first + index] ?? '') || this.eol) : piece)).join('');
  };

  document.getLineText = function (this: TrackedDocument, line: number, includeLineBreak?: boolean): string {
    const tracked = includeLineBreak === true ? linesOf(this) : null;
    return tracked?.lines[line] ?? getLineText.call(this, line, includeLineBreak);
  };

  for (const name of ['applyEdits', 'applyResolvedEdits', 'undo', 'redo'] as const) {
    const change = document[name];
    document[name] = function (this: TrackedDocument, ...args: unknown[]): unknown {
      // Told apart by its text before the change: a document may be typed into before it's first read.
      const tracked = linesOf(this);
      const result = change.apply(this, args);
      if (tracked) tracked.stale = true;
      return result;
    };
  }

  const model = DiffModel as unknown as SessionModel;
  const startEditSession = model.startEditSession;
  model.startEditSession = function (this: unknown, inputDiff: FileDiffMetadata, options: StartSessionOptions = {}, ...rest: unknown[]): DiffModel {
    const started = startEditSession.call(this, inputDiff, options, ...rest);
    const { diff } = started;
    // A session resuming a draft takes the draft's lines; any other starts from the lines read, line breaks and all.
    if (options.document == null && options.snapshot == null && diff.additionLines !== inputDiff.additionLines && mixesLineBreaks(inputDiff.additionLines.join(''))) {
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
 * The viewer hands Pierre `text` to type into (the modified text, lone CRs shown as LFs): its document keeps each
 * line's own line break when the text mixes them. Texts are told apart by their text with LFs only, which the
 * document holds, and the last handed wins: a text of one kind of line break forgets a mixed one of the same lines, so
 * a file whose line breaks were made one kind on disk is never given its old ones back. The last few are kept, until
 * a document of them is first read or changed.
 */
export function rememberLineBreaks(text: string): void {
  const key = normalizeLineBreaks(text);
  REMEMBERED.delete(key);
  if (!mixesLineBreaks(text)) return;
  REMEMBERED.set(key, text);
  if (REMEMBERED.size > MAX_REMEMBERED) REMEMBERED.delete(REMEMBERED.keys().next().value!);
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

let installed = false;

/** Texts a diff may be typed into at once: the diff's, the whole-file editor's, a merge's hand-editing, and a spare. */
const MAX_REMEMBERED = 4;
const REMEMBERED = new Map<string, string>();

interface Tracked {
  /** The document's text, each line with its own line break. */
  text: string;
  lines: string[];
  /** The document changed since `text` was worked out. */
  stale: boolean;
  /** The text at each version the document had, for an undo or redo to go back to: the last `MAX_VERSIONS`. */
  versions: Map<number, string>;
}

/** Versions an undo or redo can go back to with their own line breaks, as far back as a session's typing goes. */
const MAX_VERSIONS = 200;

function rememberVersion(tracked: Tracked, version: number): void {
  tracked.versions.delete(version);
  tracked.versions.set(version, tracked.text);
  if (tracked.versions.size > MAX_VERSIONS) tracked.versions.delete(tracked.versions.keys().next().value!);
}

/** Each document read, with its own line breaks, or null for one Pierre writes as it was. */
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
  getText(range?: TextRange): string;
  getLineText(line: number, includeLineBreak?: boolean): string;
  applyEdits(...args: unknown[]): unknown;
  applyResolvedEdits(...args: unknown[]): unknown;
  undo(...args: unknown[]): unknown;
  redo(...args: unknown[]): unknown;
}

interface SessionModel {
  startEditSession(inputDiff: FileDiffMetadata, options?: StartSessionOptions, ...rest: unknown[]): DiffModel;
}
