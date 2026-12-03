import { toPhrase } from '@shared/fuzzyScore';
import { queryWordsOf } from '@shared/pathWords';

/**
 * The words of a filter's query, lower case, in the order typed: what a row must hold and `Highlight` marks. The one
 * splitter a search of paths shares (`queryWordsOf`), so what is marked is what matched.
 */
export function queryWords(query: string): string[] {
  return queryWordsOf(query);
}

/** True when every word of the query appears somewhere in the text, in any order and case. For free text like comments. */
export function matchesAllWords(text: string, query: string): boolean {
  return holdsEveryWord(text.toLowerCase(), queryWords(query));
}

/**
 * The words test itself, on a text already lower-cased: what a list's filter and the comment editor's suggestions
 * (`rankCandidates`, which lower-cases its index once) share, so a word matches in one exactly when in the other.
 */
export function holdsEveryWord(lowerCased: string, words: readonly string[]): boolean {
  return words.length > 0 && words.every((word) => lowerCased.includes(word));
}

/** How a list's filter joins the texts a row shows before it looks for the words (`matchesWordFilter`). */
export function filterHaystack(texts: readonly string[]): string {
  return texts.join('\n');
}

/**
 * A list filter over the texts a row shows: every word of the query in one of them (a blank query keeps every row).
 * `Highlight` marks the same words in each, so what is marked is what made the row match.
 */
export function matchesWordFilter(texts: readonly string[], query: string): boolean {
  return !query.trim() || matchesAllWords(filterHaystack(texts), query);
}

/** How convincing a word match is, from 0 to 1, on the same scale as `fuzzyMatchQuality`. */
export function wordMatchQuality(text: string, query: string): number {
  if (!matchesAllWords(text, query)) return 0;
  const haystack = text.toLowerCase();
  const needle = toPhrase(query);
  if (haystack === needle) return 1;
  if (haystack.startsWith(needle)) return 0.9;
  return haystack.includes(needle) ? 0.8 : 0.6;
}
