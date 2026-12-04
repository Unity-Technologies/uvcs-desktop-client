import { diffArrays } from 'diff';

/**
 * Line breaks of texts the diffs show: LF, CRLF, and the lone CR of classic Mac OS files. Pierre and `diff` break lines
 * only at LF, so a file of lone CRs would show as one line: diffs show each lone CR as a LF (`shownText`), which keeps
 * the lines and their count, and edits go back to the file with its own line breaks (`diskText`).
 */

const LONE_CR = /\r(?!\n)/;
const LONE_CRS = /\r(?!\n)/g;
const BARE_LF = /(?:^|[^\r])\n/;
const LINES = /[^\r\n]*(?:\r\n|\r|\n)|[^\r\n]+$/g;
/** Past this many lines told apart, edits in between aren't matched line by line (`diskText`). */
const MAX_MATCHED_EDITS = 2_000;

export type LineBreak = '\r\n' | '\r' | '\n';

export function hasLoneCr(text: string): boolean {
  return text.includes('\r') && LONE_CR.test(text);
}

/** The text as a diff shows it: every lone CR as a LF. The same text when it has none. */
export function shownText(text: string): string {
  return hasLoneCr(text) ? text.replace(LONE_CRS, '\n') : text;
}

/** The lines of a text, each with its line break (CRLF, CR or LF); the last one has none when the text doesn't end with one. */
export function splitLines(text: string): string[] {
  return text.match(LINES) ?? [];
}

/** The line break a line ends with, if any. */
export function lineBreakOf(line: string): LineBreak | '' {
  if (line.endsWith('\r\n')) return '\r\n';
  if (line.endsWith('\n')) return '\n';
  return line.endsWith('\r') ? '\r' : '';
}

/** Whether the text ends with a line break of any kind. */
export function endsWithLineBreak(text: string): boolean {
  return text.endsWith('\n') || text.endsWith('\r');
}

/** The line break most of the lines end with (LF on a tie); none when no line has one. */
export function dominantLineBreak(lines: string[]): LineBreak | undefined {
  const counts = { '\n': 0, '\r\n': 0, '\r': 0 };
  for (const line of lines) {
    const lineBreak = lineBreakOf(line);
    if (lineBreak) counts[lineBreak]++;
  }
  const [most, count] = (Object.entries(counts) as [LineBreak, number][]).reduce((best, entry) => (entry[1] > best[1] ? entry : best));
  return count > 0 ? most : undefined;
}

/**
 * Whether a text ends its lines with more than one kind of line break (CRLF, LF, lone CR). Run on the saved text at
 * every keystroke (`diskText`), so it reads the text without splitting it: a text with no CR has LFs only.
 */
export function mixesLineBreaks(text: string): boolean {
  if (!text.includes('\r')) return false;
  const kinds = [text.includes('\r\n'), BARE_LF.test(text), LONE_CR.test(text)];
  return kinds.filter(Boolean).length > 1;
}

/**
 * The text to write for `shown`, the file's text as the diff showed it (typed into, lines discarded) when it was
 * `disk`. The lines kept keep their line break from `disk`, and so does a line typed into (a change that puts in as
 * many lines as it takes out); in a change that puts in more or fewer, its last line keeps the last one's, as an
 * editor's Enter or a join leaves it; other new lines take the file's most common line break, so a file of lone CRs
 * stays one. Only a file with lone CRs, or one mixing line breaks, needs it: Pierre's editor keeps one line
 * break, the file's first, and writes every line with it (`TextDocument.getText`). Any other file is written as shown.
 */
export function diskText(shown: string, disk: string): string {
  if (!hasLoneCr(disk) && !mixesLineBreaks(disk)) return shown;
  const diskLines = splitLines(disk);
  const shownLines = splitLines(shown);
  // Lines compare by their text and whether they end the line, whatever their line break.
  const diskKeys = diskLines.map(lineKey);
  const shownKeys = shownLines.map(lineKey);
  const lineBreak = dominantLineBreak(diskLines) ?? '\n';
  const adopt = (line: string): string => (lineBreakOf(line) ? withoutLineBreak(line) + lineBreak : line);
  const typedInto = (line: string, own: string): string => (lineBreakOf(line) && lineBreakOf(own) ? withoutLineBreak(line) + lineBreakOf(own) : adopt(line));

  let start = 0;
  while (start < diskKeys.length && start < shownKeys.length && diskKeys[start] === shownKeys[start]) start++;
  let end = 0;
  while (end < diskKeys.length - start && end < shownKeys.length - start && diskKeys[diskKeys.length - 1 - end] === shownKeys[shownKeys.length - 1 - end]) end++;

  /**
   * Lines that replace others: as many as they replace, each was typed into and keeps its own line break; more or fewer
   * (a line split by Enter, two joined), the last ends with the last one's, which an editor leaves at the end of what
   * was typed, and the rest take the file's most common.
   */
  const replacedLines = (lines: string[], replaced: string[]): string[] =>
    lines.map((line, index) => {
      if (lines.length === replaced.length) return typedInto(line, replaced[index]!);
      return index === lines.length - 1 ? typedInto(line, replaced.at(-1)!) : adopt(line);
    });

  const middle: string[] = [];
  const changes = diffArrays(diskKeys.slice(start, diskKeys.length - end), shownKeys.slice(start, shownKeys.length - end), { maxEditLength: MAX_MATCHED_EDITS });
  if (changes) {
    let diskIndex = start;
    let shownIndex = start;
    for (let index = 0; index < changes.length; index++) {
      const change = changes[index]!;
      const next = changes[index + 1];
      if (change.removed && next?.added) {
        middle.push(...replacedLines(shownLines.slice(shownIndex, shownIndex + next.count), diskLines.slice(diskIndex, diskIndex + change.count)));
        diskIndex += change.count;
        shownIndex += next.count;
        index++;
      } else if (change.removed) {
        diskIndex += change.count;
      } else if (change.added) {
        middle.push(...shownLines.slice(shownIndex, shownIndex + change.count).map(adopt));
        shownIndex += change.count;
      } else {
        middle.push(...diskLines.slice(diskIndex, diskIndex + change.count));
        diskIndex += change.count;
        shownIndex += change.count;
      }
    }
  } else {
    middle.push(...shownLines.slice(start, shownLines.length - end).map(adopt));
  }
  return [...diskLines.slice(0, start), ...middle, ...diskLines.slice(diskLines.length - end)].join('');
}

/** A line as `diskText` compares it: its text, and whether a line break ends it (any kind). */
function lineKey(line: string): string {
  const text = withoutLineBreak(line);
  return text.length === line.length ? text : `${text}\n`;
}

function withoutLineBreak(line: string): string {
  return line.slice(0, line.length - lineBreakOf(line).length);
}

/**
 * Whether one text breaks its lines with lone CRs only and the other with LFs only. Both show their line breaks as LF,
 * yet they differ: a diff that recognizes line endings tells them apart (`lineDiffOptions`). A text mixing both can't
 * say which of its LFs were CRs, so it compares as shown.
 */
export function crAgainstLf(original: string, modified: string): boolean {
  const originalCr = hasLoneCr(original);
  // Most texts have no lone CR on either side: no need to look for LFs then.
  if (originalCr === hasLoneCr(modified)) return false;
  const [cr, other] = originalCr ? [original, modified] : [modified, original];
  return !BARE_LF.test(cr) && BARE_LF.test(other);
}
