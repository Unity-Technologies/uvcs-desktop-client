// The lines of a file's versions where a search matched, as Find in files lists them: one row per line, its matches
// marked; searching both versions, a line in both told once, and one in only one of them told so.

import type { LineMatch, MatchSide } from '@shared/domain/findInFiles';
import { findInText, MAX_MATCHES, type CodeMatch, type FindOptions } from '@shared/textSearch';

/**
 * The most characters of a line a row shows: a minified file's line runs to megabytes, and a row shows a few hundred
 * at most. The legacy client cut its lines at 300 too.
 */
export const MAX_EXCERPT = 300;

/** Characters kept before a long line's first match, so it reads in its context. */
const CONTEXT_BEFORE = 40;

/** A version of a file, read. */
export interface ReadVersion {
  side: MatchSide;
  text: string;
}

/**
 * The lines of a file's versions where `query` matched, each once with every match in it marked, those of the version
 * before first, each version's in line order. Matched as the diff's own Find matches (`findInText`), on the lines
 * Pierre shows (LF, CRLF or a lone CR break them), so the line and characters a row names are where the diff marks them.
 * With both versions, a line whose text is in both (`linesInBoth`) is told once, as the version after's; the others are
 * `only` in theirs. At most `limit` matches are read.
 */
export function lineMatches(versions: readonly ReadVersion[], query: string, options: FindOptions, limit = MAX_MATCHES): { lines: LineMatch[]; capped: boolean } {
  const lines = versions.map(({ text }) => text.split(/\r\n|\n|\r/));
  const inBoth = versions.length === 2 ? linesInBoth(lines[0]!, lines[1]!) : null;
  const found: LineMatch[] = [];
  let capped = false;
  for (const [i, { side, text }] of versions.entries()) {
    const searched = findInText(text, query, options, limit - found.length);
    capped ||= searched.capped;
    for (const onLine of byLine(searched.matches)) {
      const shared = inBoth?.[i]![onLine[0]!.line - 1];
      // Told once, as the version after's.
      if (shared && side === 'before') continue;
      const excerpt = lineExcerpt(lines[i]![onLine[0]!.line - 1]!, onLine, side);
      found.push(inBoth ? { ...excerpt, ...(shared ? { inBoth: true as const } : { only: true as const }) } : excerpt);
    }
    if (capped) break;
  }
  return { lines: found, capped };
}

/**
 * Which lines of each version are in the other too, by their text, a line repeated paired in order with the other's
 * repeats: the third `}` of one version is in the other when it has three. A count, not a diff: a line that moved is
 * in both, as it is. Linear in the lines.
 */
export function linesInBoth(before: readonly string[], after: readonly string[]): [boolean[], boolean[]] {
  return [pairedIn(before, after), pairedIn(after, before)];
}

function pairedIn(lines: readonly string[], other: readonly string[]): boolean[] {
  const counts = new Map<string, number>();
  for (const line of other) counts.set(line, (counts.get(line) ?? 0) + 1);
  return lines.map((line) => {
    const left = counts.get(line) ?? 0;
    if (left > 0) counts.set(line, left - 1);
    return left > 0;
  });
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
