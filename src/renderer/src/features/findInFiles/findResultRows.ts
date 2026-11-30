import type { FileMatches, LineMatch } from '@shared/domain/findInFiles';
import type { ItemType } from '@shared/domain/pendingChanges';
import type { StatusMark } from '../../components/ItemStatusMark';
import type { FocusedLines } from '../../app/navigation/pages';

/** Which versions' lines the results show: Both · Before · After, a filter of what was found, never of what's read. */
export type ShownVersions = 'both' | 'before' | 'after';

/**
 * The files found with the lines of the versions shown: Before, the lines in the version before (removed, or in both);
 * After, those in the version after (added, or in both). A file with none shown goes.
 */
export function filesShown(files: readonly FileMatches[], shown: ShownVersions): FileMatches[] {
  if (shown === 'both') return [...files];
  return files.flatMap((file) => {
    const lines = file.lines.filter((line) => line.side === shown || line.inBoth === true);
    return lines.length === 0 ? [] : [{ ...file, lines }];
  });
}

/**
 * A file found, as the list it was searched in shows it (`SearchedFiles.headerOf`): its icon, where it was moved from,
 * its status.
 */
export interface FoundFileHeader {
  itemType: ItemType;
  oldPath?: string;
  status: StatusMark;
}

/** A row of Find in files' results: a file, as its list shows it, or one of its lines under it. */
export type FindResultRow =
  | { kind: 'file'; key: string; path: string; header: FoundFileHeader | undefined; count: number; folded: boolean }
  | {
      kind: 'line';
      key: string;
      path: string;
      match: LineMatch;
      marker: LineMarker;
      numbers: LineNumbers;
      /** It's the line right after the one above it, in the same version, marked alike: the two read as one block. */
      followsAbove: boolean;
    };

/**
 * How a line is marked, as the diff marks it: removed (only in the version before), added (only after), unchanged (in
 * both, unmarked as the diff leaves it), or nothing known when one version was searched.
 */
export type LineMarker = 'removed' | 'added' | 'unchanged' | null;

/**
 * The results' rows: each file, in the order found, its lines under it unless folded. A file's row is headed as its
 * list shows it (its icon, its status), found by its path.
 */
export function findResultRows(files: readonly FileMatches[], folded: ReadonlySet<string>, headerOf: (path: string) => FoundFileHeader | undefined): FindResultRow[] {
  return files.flatMap((file) => {
    const isFolded = folded.has(file.path);
    const fileRow: FindResultRow = { kind: 'file', key: fileKey(file.path), path: file.path, header: headerOf(file.path), count: file.lines.length, folded: isFolded };
    if (isFolded) return [fileRow];
    return [
      fileRow,
      ...file.lines.map(
        (match, i): FindResultRow => ({
          kind: 'line',
          key: lineKey(file.path, match),
          path: file.path,
          match,
          marker: lineMarker(match),
          numbers: lineNumbersOf(match, file.bothVersions),
          followsAbove: i > 0 && follows(file.lines[i - 1]!, match),
        }),
      ),
    ];
  });
}

/**
 * Whether `line` is the line right after `above` in the file, marked alike: one of the version after that comes next in
 * it (and next in the version before, for lines in both), or one only before right after another only before.
 */
function follows(above: LineMatch, line: LineMatch): boolean {
  if (lineMarker(above) !== lineMarker(line) || above.side !== line.side || line.line !== above.line + 1) return false;
  return above.beforeLine === undefined || line.beforeLine === above.beforeLine + 1;
}

function fileKey(path: string): string {
  return `file\0${path}`;
}

function lineKey(path: string, { side, line }: LineMatch): string {
  return `line\0${path}\0${side}\0${line}`;
}

/** The row ↓ goes to from the search field: the first line found, else the first file; none without results. */
export function firstResultKey(rows: readonly FindResultRow[]): string | null {
  return (rows.find((row) => row.kind === 'line') ?? rows[0])?.key ?? null;
}

/** The diff's mark for a line: removed or added where it's in one version only, unchanged in both; none when one version was searched. */
export function lineMarker({ side, only, inBoth }: LineMatch): LineMarker {
  if (inBoth) return 'unchanged';
  if (!only) return null;
  return side === 'before' ? 'removed' : 'added';
}

/**
 * A line's numbers as the diff's gutter shows them: one in each version when both were read (none in a version it
 * isn't in, drawn as a dot), as a unified diff's two columns; its one number when only one version was (an added or
 * deleted file, or a search of one version), as the diff of an added file has one column.
 */
export type LineNumbers = { columns: 2; before: number | null; after: number | null } | { columns: 1; line: number };

export function lineNumbersOf({ side, line, beforeLine }: LineMatch, bothVersions: boolean): LineNumbers {
  if (!bothVersions) return { columns: 1, line };
  if (side === 'before') return { columns: 2, before: line, after: null };
  return { columns: 2, before: beforeLine ?? null, after: line };
}

/** What a line's mark says, in its tooltip: an unchanged line's says so though it shows no sign. */
export const MARKER_TIPS: Record<Exclude<LineMarker, null>, string> = {
  removed: 'Removed by this change',
  added: 'Added by this change',
  unchanged: 'In both versions',
};

/** The lines a result opens the diff on: its line, on its version's side. */
export function focusedLinesOf({ side, line }: LineMatch): FocusedLines {
  return { side: side === 'before' ? 'old' : 'new', first: line, last: line };
}

/** What a key does on a row: the file's lines fold or unfold (← →), or the selection moves to the file's row (← on a line). */
export type ResultKeyAction = { kind: 'fold'; path: string; folded: boolean } | { kind: 'select'; key: string } | null;

/** ← folds a file and goes from a line up to its file; → unfolds a file. Every other key is the list's. */
export function resultKeyAction(row: FindResultRow, key: string): ResultKeyAction {
  if (key === 'ArrowLeft') return row.kind === 'line' ? { kind: 'select', key: fileKey(row.path) } : row.folded ? null : { kind: 'fold', path: row.path, folded: true };
  if (key === 'ArrowRight' && row.kind === 'file' && row.folded) return { kind: 'fold', path: row.path, folded: false };
  return null;
}

/** A piece of a line's text, matched or not. */
export interface TextPart {
  text: string;
  matched: boolean;
}

/** Past how many characters a first match is cut to: a line whose match starts before shows from its start. */
export const CUT_PAST = 40;

/** How many characters a cut row keeps before its first match, so it reads in its context. */
export const LEAD_BEFORE_MATCH = 24;

/**
 * A line's text in pieces, its matches apart, as a row shows it: from its start, unless its first match starts past
 * `CUT_PAST` characters, which a narrow column would hide: then from `LEAD_BEFORE_MATCH` characters before it. An
 * ellipsis says where it was cut, here or by the main process.
 */
export function lineParts({ text, ranges, cutBefore, cutAfter }: Pick<LineMatch, 'text' | 'ranges' | 'cutBefore' | 'cutAfter'>): TextPart[] {
  const first = ranges[0]?.start ?? 0;
  const start = first > CUT_PAST ? first - LEAD_BEFORE_MATCH : 0;
  const parts: TextPart[] = [];
  let at = start;
  for (const range of ranges) {
    if (range.start > at) parts.push({ text: text.slice(at, range.start), matched: false });
    parts.push({ text: text.slice(Math.max(range.start, at), range.end), matched: true });
    at = Math.max(at, range.end);
  }
  if (at < text.length) parts.push({ text: text.slice(at), matched: false });
  if (start > 0 || cutBefore) parts.unshift({ text: '…', matched: false });
  if (cutAfter) parts.push({ text: '…', matched: false });
  return parts;
}

/**
 * What ⇧⌘F searches for from the text selected in the diff, as code editors take it: a selection on one line, as it
 * is; none for nothing selected, only spaces, or several lines (then the field keeps what it held).
 */
export function searchTextOfSelection(selected: string | null): string | null {
  if (selected === null || selected.trim() === '' || /[\r\n]/.test(selected)) return null;
  return selected;
}

/**
 * How many digits the results' line numbers take, the widest of the files shown, folded or not, so folding one never
 * moves the others: the numbers' columns are as wide as that, as the diff's gutter is as wide as its file's last line.
 * One at least.
 */
export function lineNumberDigits(files: readonly FileMatches[]): number {
  let widest = 1;
  for (const file of files) {
    for (const match of file.lines) {
      const numbers = lineNumbersOf(match, file.bothVersions);
      const shown = numbers.columns === 2 ? [numbers.before, numbers.after] : [numbers.line];
      widest = Math.max(widest, ...shown.map((number) => String(number ?? 0).length));
    }
  }
  return widest;
}
