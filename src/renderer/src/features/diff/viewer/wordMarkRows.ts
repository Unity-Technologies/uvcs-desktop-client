import { cleanLastNewline, pushOrJoinSpan, type LineDiffTypes } from '@pierre/diffs';
import { diffChars, diffWordsWithSpace, type ChangeObject } from 'diff';

/** Characters of a line marked as changed: `start` to `end`, not included. */
export interface MarkRange {
  start: number;
  end: number;
}

/** The characters to mark in lines of a diff, by line number on each side, drawn over Pierre's rows (`useWordMarks`). */
export interface WordMarksByLine {
  deletions: Map<number, MarkRange[]>;
  additions: Map<number, MarkRange[]>;
}

/** The marks of a pair of lines, the line removed and the line that replaces it. */
export interface LineWordMarks {
  deletion: MarkRange[];
  addition: MarkRange[];
}

/**
 * The words two lines change, marked as Pierre (1.7.2) marks them when it renders a diff
 * (`computeLineDiffRanges`): the same line diff (`diffWordsWithSpace`, or
 * `diffChars` for "char"), its spans joined as Pierre joins them (`pushOrJoinSpan`), nothing on lines longer than
 * `maxLineDiffLength`.
 */
export function lineWordMarks(deletionLine: string, additionLine: string, lineDiffType: LineDiffTypes, maxLineDiffLength: number): LineWordMarks {
  const removed = cleanLastNewline(deletionLine);
  const added = cleanLastNewline(additionLine);
  if (lineDiffType === 'none' || removed.length > maxLineDiffLength || added.length > maxLineDiffLength) return { deletion: [], addition: [] };
  const changes = lineDiffType === 'char' ? diffChars(removed, added) : diffWordsWithSpace(removed, added);
  if (lineDiffType === 'word-line') return wholeChangeMarks(changes);
  const enableJoin = lineDiffType === 'word-alt';
  const deletionSpans: [0 | 1, string][] = [];
  const additionSpans: [0 | 1, string][] = [];
  const last = changes.at(-1);
  for (const item of changes) {
    const isLastItem = item === last;
    if (!item.added && !item.removed) {
      pushOrJoinSpan({ item, arr: deletionSpans, enableJoin, isNeutral: true, isLastItem });
      pushOrJoinSpan({ item, arr: additionSpans, enableJoin, isNeutral: true, isLastItem });
    } else {
      pushOrJoinSpan({ item, arr: item.removed ? deletionSpans : additionSpans, enableJoin, isLastItem });
    }
  }
  return { deletion: markedSpans(deletionSpans), addition: markedSpans(additionSpans) };
}

function markedSpans(spans: [0 | 1, string][]): MarkRange[] {
  const marks: MarkRange[] = [];
  let offset = 0;
  for (const [marked, text] of spans) {
    if (marked === 1) marks.push({ start: offset, end: offset + text.length });
    offset += text.length;
  }
  return marks;
}

/** "word-line": one mark on each side, from the first change to the last (`pushWordLineDecorations`). */
function wholeChangeMarks(changes: ChangeObject<string>[]): LineWordMarks {
  const deletion = { start: -1, end: 0 };
  const addition = { start: -1, end: 0 };
  let deletionOffset = 0;
  let additionOffset = 0;
  for (const { value, added, removed } of changes) {
    if (removed) {
      if (deletion.start === -1) deletion.start = deletionOffset;
      deletionOffset += value.length;
      deletion.end = deletionOffset;
    } else if (added) {
      if (addition.start === -1) addition.start = additionOffset;
      additionOffset += value.length;
      addition.end = additionOffset;
    } else {
      deletionOffset += value.length;
      additionOffset += value.length;
    }
  }
  return { deletion: deletion.start === -1 ? [] : [deletion], addition: addition.start === -1 ? [] : [addition] };
}

/** The characters marks cover, in order, marks that touch read as one, as a row shows them. */
export function coveredMarks(marks: readonly MarkRange[]): MarkRange[] {
  const covered: MarkRange[] = [];
  for (const mark of marks) if (mark.end > mark.start) addMark(covered, { ...mark });
  return covered;
}

function addMark(marks: MarkRange[], mark: MarkRange): void {
  const previous = marks.at(-1);
  if (previous && previous.end >= mark.start) previous.end = Math.max(previous.end, mark.end);
  else marks.push(mark);
}
