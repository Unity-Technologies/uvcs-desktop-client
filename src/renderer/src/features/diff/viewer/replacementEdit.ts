import { diffArrays } from 'diff';
/** A position in a text: zero-based line and character, as the editor takes them. */
interface TextPosition {
  line: number;
  character: number;
}

/** One replacement of a range of the text, in the editor's terms. */
export interface TextReplacement {
  range: { start: TextPosition; end: TextPosition };
  newText: string;
}

/** Past this many lines told apart, the lines between the first and the last that differ go as one edit. */
const MAX_MATCHED_EDITS = 2_000;

/**
 * The edits that turn `before` into `after`, one for each run of lines that differ, in document order: the editor
 * takes them as one change, so it keeps the caret, the scroll and an undo step that matches what changed, and the
 * lines between two runs are never part of an edit (each keeps its own line break: `pierreLineBreaks`). Empty when
 * equal.
 */
export function replacementEdits(before: string, after: string): TextReplacement[] {
  if (before === after) return [];
  const old = splitLines(before);
  const next = splitLines(after);
  let common = 0;
  while (common < old.length && common < next.length && old[common] === next[common]) common++;
  let trailing = 0;
  while (trailing < old.length - common && trailing < next.length - common && old[old.length - 1 - trailing] === next[next.length - 1 - trailing]) trailing++;
  const changes = diffArrays(old.slice(common, old.length - trailing), next.slice(common, next.length - trailing), { maxEditLength: MAX_MATCHED_EDITS });
  const edits: TextReplacement[] = [];
  const replace = (oldStart: number, oldEnd: number, lines: string[]): void => {
    const end = oldEnd < old.length ? { line: oldEnd, character: 0 } : endOf(before, old);
    edits.push({ range: { start: { line: oldStart, character: 0 }, end }, newText: lines.join('') });
  };
  if (!changes) {
    replace(common, old.length - trailing, next.slice(common, next.length - trailing));
    return edits;
  }
  let oldLine = common;
  let pending: { start: number; end: number; lines: string[] } | null = null;
  for (const change of changes) {
    if (!change.added && !change.removed) {
      if (pending) replace(pending.start, pending.end, pending.lines);
      pending = null;
      oldLine += change.count;
      continue;
    }
    pending ??= { start: oldLine, end: oldLine, lines: [] };
    if (change.removed) {
      oldLine += change.count;
      pending.end = oldLine;
    } else pending.lines.push(...change.value);
  }
  if (pending) replace(pending.start, pending.end, pending.lines);
  return edits;
}

/** The lines of a text, each with its line break (the last one has none when the text doesn't end with one). */
function splitLines(text: string): string[] {
  return text.match(/[^\n]*\n|[^\n]+$/g) ?? [];
}

function endOf(text: string, lines: string[]): TextPosition {
  if (text === '' || text.endsWith('\n')) return { line: lines.length, character: 0 };
  return { line: lines.length - 1, character: lines.at(-1)!.length };
}
