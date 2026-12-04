import { dominantLineBreak, lineBreakOf, splitLines, type LineBreak } from '../../../lib/lineBreaks';

/**
 * The line breaks of a text mixing them, kept as what differs from its most common one (`normal`): the lines whose
 * line break is another, by line index. A CRLF file with a handful of LF lines keeps a handful of entries, whatever
 * its size or its first line.
 */
export interface LineBreakExceptions {
  /** The line break the editor writes on every line: the text's first. */
  eol: LineBreak;
  /** The text's most common line break: every line's but the exceptions', and a line break typed or pasted's. */
  normal: LineBreak;
  /** Lines whose line break isn't `normal`, by index. */
  lines: ReadonlyMap<number, LineBreak>;
}

/**
 * One edit of the editor's text: the lines it replaced (indexes, inclusive) and each line break it put in, in order:
 * its own where the text put in had it (`undefined`: typed or pasted, the text's most common).
 */
export interface LineEdit {
  startLine: number;
  endLine: number;
  insertedLineBreaks: readonly (LineBreak | undefined)[];
}

/** The line breaks of `text` that differ from its most common one; null for a text of one kind of line break. */
export function lineBreakExceptions(text: string): LineBreakExceptions | null {
  const lines = splitLines(text);
  const eol = lines.map(lineBreakOf).find((lineBreak) => lineBreak !== '');
  const normal = dominantLineBreak(lines);
  if (eol === undefined || normal === undefined) return null;
  const exceptions = new Map<number, LineBreak>();
  lines.forEach((line, index) => {
    const lineBreak = lineBreakOf(line);
    if (lineBreak !== '' && lineBreak !== normal) exceptions.set(index, lineBreak);
  });
  return exceptions.size === 0 ? null : { eol, normal, lines: exceptions };
}

/**
 * The exceptions after the edits of one change, given in document order with the lines they replaced as they were
 * before it. An edit leaves the text after its end on its last line, line break and all: its last new line keeps the
 * last replaced line's line break. Each line break it puts in is its own, or `normal`. Lines after it move by the lines it adds
 * or takes away. Edits apply from the last, so the lines of the ones before stay where they were.
 */
export function exceptionsAfterEdits(exceptions: LineBreakExceptions, edits: readonly LineEdit[]): LineBreakExceptions {
  // Typing within lines moves no line break: the same exceptions, shared by every version they stand for.
  if (edits.every((edit) => edit.startLine === edit.endLine && edit.insertedLineBreaks.length === 0)) return exceptions;
  let lines = new Map(exceptions.lines);
  for (const { startLine, endLine, insertedLineBreaks } of [...edits].reverse()) {
    const lastNewLine = startLine + insertedLineBreaks.length;
    const shift = insertedLineBreaks.length - (endLine - startLine);
    const next = new Map<number, LineBreak>();
    for (const [line, lineBreak] of lines) {
      if (line < startLine) next.set(line, lineBreak);
      else if (line > endLine) next.set(line + shift, lineBreak);
    }
    const kept = lines.get(endLine);
    if (kept !== undefined) next.set(lastNewLine, kept);
    insertedLineBreaks.forEach((lineBreak = exceptions.normal, index) => {
      if (lineBreak !== exceptions.normal) next.set(startLine + index, lineBreak);
    });
    lines = next;
  }
  return { ...exceptions, lines };
}

/**
 * `text` as the editor writes it, every line ending with `eol` (the document's, which a file read anew may change),
 * with each line's own line break, starting at line `firstLine` (a range of the text starts there). A line's text never
 * holds `eol`: the editor keeps line breaks apart.
 */
export function withLineBreaks(text: string, eol: string, exceptions: LineBreakExceptions, firstLine = 0): string {
  if (exceptions.lines.size === 0 && exceptions.normal === eol) return text;
  const pieces = text.split(eol);
  let written = '';
  pieces.forEach((piece, index) => {
    written += piece;
    if (index < pieces.length - 1) written += exceptions.lines.get(firstLine + index) ?? exceptions.normal;
  });
  return written;
}

/**
 * A short mark of a text, to tell the editor's document of it among the texts handed to the editor without keeping
 * them: its length and two 32-bit multiplicative hashes of its characters (FNV-1a, and the same with MurmurHash's
 * multiplier).
 */
export function textFingerprint(text: string): string {
  let first = 0x811c9dc5;
  let second = 0x01000193;
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    first = Math.imul(first ^ code, 0x01000193);
    second = Math.imul(second ^ code, 0x5bd1e995);
  }
  return `${text.length}:${(first >>> 0).toString(36)}:${(second >>> 0).toString(36)}`;
}
