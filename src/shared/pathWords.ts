/**
 * The words of a filter's query, lower case, in the order typed: what a row must hold and `Highlight` marks. Every list
 * filter splits a query with it (the renderer's `queryWords`), and so does a search of paths (`pathQueryWords`).
 */
export function queryWordsOf(query: string): string[] {
  return query.toLowerCase().split(/\s+/).filter(Boolean);
}

/**
 * The words of a search of paths (`queryWordsOf`), a backslash read as a slash, so a path typed the Windows way
 * matches the paths `cm` lists with slashes.
 */
export function pathQueryWords(query: string): string[] {
  return queryWordsOf(query.replaceAll('\\', '/'));
}

/**
 * Whether an item of a tree matches a search by words, the list filter's rule (`matchesWordFilter`) on a path: every
 * word is in the item's name or the names of the folders above it, in any order and case, each as a whole substring
 * (never letters scattered along the path), and at least one word is in the item's own name, or ends in it when it
 * holds a slash ("scripts/player" finds `Assets/Scripts/Player.cs`). So "network unix" finds `network/UNIX tools.pdf`,
 * and "network" alone finds the folder, not everything inside it.
 */
export function pathMatchesWords(path: string, words: readonly string[]): boolean {
  if (words.length === 0) return false;
  const lowered = path.toLowerCase();
  const nameStart = lowered.lastIndexOf('/') + 1;
  return words.every((word) => lowered.includes(word)) && words.some((word) => lowered.lastIndexOf(word) + word.length > nameStart);
}
