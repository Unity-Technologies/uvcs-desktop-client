/**
 * The words of a query, lower case, as every list filter splits them (the renderer's `queryWords`): what a path must
 * hold and what its names mark.
 */
export function pathQueryWords(query: string): string[] {
  return query.toLowerCase().split(/\s+/).filter(Boolean);
}

/**
 * Whether an item of a tree matches a search by words, the list filter's rule (`matchesWordFilter`) on a path: every
 * word is in the item's name or the names of the folders above it, in any order and case, each as a whole substring
 * (never letters scattered along the path), and at least one word is in the item's own name. So "network unix" finds
 * `network/UNIX tools.pdf`, and "network" alone finds the folder, not everything inside it.
 */
export function pathMatchesWords(path: string, words: readonly string[]): boolean {
  if (words.length === 0) return false;
  const lowered = path.toLowerCase();
  const name = lowered.slice(lowered.lastIndexOf('/') + 1);
  return words.every((word) => lowered.includes(word)) && words.some((word) => name.includes(word));
}
