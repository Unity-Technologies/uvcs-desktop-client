// The lines of a file's text where a search matched, as Find in files lists them: one row per line, its matches marked.

import type { LineMatch, MatchSide } from '@shared/domain/findInFiles';
import { findInText, MAX_MATCHES, type CodeMatch, type FindOptions } from '@shared/textSearch';

/**
 * The most characters of a line a row shows: a minified file's line runs to megabytes, and a row shows a few hundred
 * at most. The legacy client cut its lines at 300 too.
 */
export const MAX_EXCERPT = 300;

/** Characters kept before a long line's first match, so it reads in its context. */
const CONTEXT_BEFORE = 40;

/**
 * The lines of `text` where `query` matched, each once with every match in it marked, in line order. Matched as the
 * diff's own Find matches (`findInText`), on the lines Pierre shows (LF, CRLF or a lone CR break them), so the line
 * and characters a row names are where the diff marks them. At most `limit` matches are read.
 */
export function lineMatches(text: string, query: string, options: FindOptions, side: MatchSide, limit = MAX_MATCHES): { lines: LineMatch[]; capped: boolean } {
  const { matches, capped } = findInText(text, query, options, limit);
  if (matches.length === 0) return { lines: [], capped };
  const lines = text.split(/\r\n|\n|\r/);
  return { lines: byLine(matches).map((onLine) => lineExcerpt(lines[onLine[0]!.line - 1]!, onLine, side)), capped };
}

/** The matches, grouped by their line, in order. */
function byLine(matches: readonly CodeMatch[]): CodeMatch[][] {
  const groups: CodeMatch[][] = [];
  for (const match of matches) {
    const last = groups.at(-1);
    if (last?.[0]!.line === match.line) last.push(match);
    else groups.push([match]);
  }
  return groups;
}

/**
 * A matched line as a row shows it: without its indentation, which says nothing in a list of lines, and a long one cut
 * to `MAX_EXCERPT` characters from a little before its first match, saying where it goes on. The matches are marked
 * where they fall in what's shown; a match the cut ends inside is marked up to the cut.
 */
export function lineExcerpt(line: string, matches: readonly CodeMatch[], side: MatchSide): LineMatch {
  const indentation = line.length - line.trimStart().length;
  const firstMatch = matches[0]!.start;
  const start = Math.max(Math.min(indentation, firstMatch), line.length - indentation > MAX_EXCERPT ? firstMatch - CONTEXT_BEFORE : 0);
  const end = Math.min(line.length, start + MAX_EXCERPT);
  const ranges = matches.filter((match) => match.start < end).map((match) => ({ start: match.start - start, end: Math.min(match.end, end) - start }));
  return {
    side,
    line: matches[0]!.line,
    text: line.slice(start, end),
    cutBefore: start > indentation,
    cutAfter: end < line.length,
    ranges,
  };
}
