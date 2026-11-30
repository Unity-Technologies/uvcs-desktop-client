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
  /** The file is only in this version (added or deleted): every line of it is `only` in it. */
  onlyVersion?: true;
  /** It is both versions (a move alone): every line of it is in both, at the same number. */
  bothSides?: true;
}

/**
 * The lines of a file's versions where `query` matched, each once with every match in it marked. Matched as the
 * diff's own Find matches (`findInText`), on the lines Pierre shows (LF, CRLF or a lone CR break them), so the line and
 * characters a row names are where the diff marks them. With both versions, a line whose text is in both
 * (`pairedLines`) is told once, as the version after's with its number before, and the others are `only` in theirs,
 * in the order a unified diff shows them (`diffOrder`). At most `maxLines` lines are told, and at most `MAX_MATCHES`
 * matches read in each version; `capped` says either cut what was found.
 */
export function lineMatches(versions: readonly ReadVersion[], query: string, options: FindOptions, maxLines = Infinity): { lines: LineMatch[]; capped: boolean } {
  const searched = versions.map(({ text }) => findInText(text, query, options, MAX_MATCHES));
  let capped = searched.some((one) => one.capped);
  if (searched.every((one) => one.matches.length === 0)) return { lines: [], capped };
  const lines = versions.map(({ text }) => text.split(/\r\n|\n|\r/));
  // Only a file with matches is paired: most files of a search have none.
  const pairs = versions.length === 2 ? pairedLines(lines[0]!, lines[1]!) : null;
  const found: { match: LineMatch; order: number[] }[] = [];
  for (const [i, { side }] of versions.entries()) {
    for (const onLine of byLine(searched[i]!.matches)) {
      const index = onLine[0]!.line - 1;
      const excerpt = lineExcerpt(lines[i]![index]!, onLine, side);
      if (!pairs) {
        found.push({ match: aloneMatch(excerpt, versions[i]!), order: [i, index] });
        continue;
      }
      const paired = side === 'before' ? pairs.afterOf[index]! : pairs.beforeOf[index]!;
      // Told once, as the version after's.
      if (paired !== null && side === 'before') continue;
      const match: LineMatch = paired === null ? { ...excerpt, only: true } : { ...excerpt, inBoth: true, beforeLine: paired + 1 };
      found.push({ match, order: diffOrder(pairs, side, index) });
    }
  }
  const ordered = found.sort((a, b) => compareOrders(a.order, b.order)).map(({ match }) => match);
  if (ordered.length > maxLines) capped = true;
  return { lines: ordered.slice(0, maxLines), capped };
}

/**
 * Which line of the other version each line is paired with, by its text, a repeated line paired in order with the
 * other's repeats (the third `}` of one version with the other's third): null for a line whose text the other hasn't.
 * A count, not a diff: a line that moved is in both, as it is. Linear in the lines.
 */
export function pairedLines(before: readonly string[], after: readonly string[]): PairedLines {
  const waiting = new Map<string, number[]>();
  after.forEach((line, index) => {
    const indexes = waiting.get(line);
    if (indexes) indexes.push(index);
    else waiting.set(line, [index]);
  });
  const beforeOf: (number | null)[] = after.map(() => null);
  const placeAfter: number[] = [];
  let lastPaired = -1;
  const afterOf = before.map((line, index) => {
    placeAfter.push(lastPaired + 1);
    const paired = waiting.get(line)?.shift();
    if (paired === undefined) return null;
    beforeOf[paired] = index;
    lastPaired = paired;
    return paired;
  });
  return { afterOf, beforeOf, placeAfter };
}

/** Each version's lines paired with the other's (`pairedLines`). */
export interface PairedLines {
  afterOf: (number | null)[];
  beforeOf: (number | null)[];
  /**
   * Where each line of the version before goes among the version after's, in a unified diff's order: just past the
   * line after that the last line in both before it is paired with, at the top without one.
   */
  placeAfter: number[];
}

/**
 * Where a line goes in a unified diff's order: a line of the version after at its place; a line only in the version
 * before at its `placeAfter`, ahead of the lines added there.
 */
function diffOrder(pairs: PairedLines, side: MatchSide, index: number): number[] {
  return side === 'after' ? [index, 1] : [pairs.placeAfter[index]!, 0, index];
}

function compareOrders(a: readonly number[], b: readonly number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const difference = (a[i] ?? 0) - (b[i] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

/** A line of a version read alone: in it only (an added or deleted file), in both (a move alone), or not known. */
function aloneMatch(excerpt: LineMatch, { onlyVersion, bothSides }: ReadVersion): LineMatch {
  if (onlyVersion) return { ...excerpt, only: true };
  if (bothSides) return { ...excerpt, inBoth: true, beforeLine: excerpt.line };
  return excerpt;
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
