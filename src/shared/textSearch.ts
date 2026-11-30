// Finding text, line by line, as a person types it in a search field: literally or as a pattern, matching case or
// not, whole words or not. One rule for every search of the app: the diff's Find (`useCodeFind`) and Find in files,
// which reads the files in the main process (`main/findInFiles`), so a match the list shows is the one the diff marks.

/** How the text typed is matched. */
export interface FindOptions {
  matchCase: boolean;
  /** Only where the text stands as a word of its own: no letter, digit or underscore just before or after it. */
  wholeWord: boolean;
  /** The text is a regular expression (JavaScript's, Unicode-aware). */
  regex: boolean;
}

/** Where a match is: its line, one-based, and its characters in that line (UTF-16, as the page counts them), `[start, end)`. */
export interface CodeMatch {
  line: number;
  start: number;
  end: number;
}

/** The matches of a search, in the order of the text, and whether there were more than it kept. */
export interface FoundMatches {
  matches: CodeMatch[];
  capped: boolean;
}

/**
 * The most matches a search keeps: a letter typed into a huge file matches millions of times, and the count says
 * "10,000+" past this. Each match is drawn only while its row is on screen, so what's kept is what costs.
 */
export const MAX_MATCHES = 10_000;

const NOTHING_FOUND: FoundMatches = { matches: [], capped: false };

/**
 * Every place `query` stands in `text`, line by line (a match never spans a line break: LF, CRLF or a lone CR, as
 * Pierre breaks the lines it shows), in the order of the text. The text literally, unless `regex`: then a pattern, one
 * that doesn't compile (a `(` typed on the way to `(a|b)`) finding nothing, and an empty match (`^`, `a*`) skipped, as
 * there's nothing to mark. Ignoring case, letters match as Unicode folds them one for one (`σ` finds `Σ` and `ς`), so
 * each match keeps its length in the line and marks the characters it found. Past `limit`, the matches kept are those
 * from `fromLine` on, going round from the top: the ones around where the user searches from, never only the file's
 * first.
 */
export function findInText(text: string, query: string, options: FindOptions, limit = MAX_MATCHES, fromLine = 1): FoundMatches {
  if (!query) return NOTHING_FOUND;
  const pattern = matchPattern(query, options);
  if (!pattern) return NOTHING_FOUND;
  const lines = text.split(/\r\n|\n|\r/);
  const first = Math.min(Math.max(fromLine, 1), lines.length) - 1;
  const after: CodeMatch[] = [];
  const before: CodeMatch[] = [];
  for (let step = 0; step < lines.length; step++) {
    const index = (first + step) % lines.length;
    const kept = index >= first ? after : before;
    pattern.lastIndex = 0;
    for (let found = pattern.exec(lines[index]!); found; found = pattern.exec(lines[index]!)) {
      if (found[0].length === 0) {
        pattern.lastIndex++;
        continue;
      }
      if (after.length + before.length === limit) return { matches: [...before, ...after], capped: true };
      kept.push({ line: index + 1, start: found.index, end: found.index + found[0].length });
    }
  }
  return { matches: [...before, ...after], capped: false };
}

/** The pattern a search runs, line by line; null for a regular expression that doesn't compile. */
export function matchPattern(query: string, { matchCase, wholeWord, regex }: FindOptions, mode: 'g' | 'y' = 'g'): RegExp | null {
  const text = regex ? `(?:${query})` : query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const source = wholeWord ? `(?<![\\p{L}\\p{N}_])${text}(?![\\p{L}\\p{N}_])` : text;
  try {
    return new RegExp(source, `${mode}u${matchCase ? '' : 'i'}`);
  } catch {
    return null;
  }
}
