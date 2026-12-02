/**
 * The words of a query, lower case, as every list filter splits them (the renderer's `queryWords` is this): what a
 * path must hold and what its names mark. A backslash reads as a slash, so a path typed the Windows way matches.
 */
export function pathQueryWords(query: string): string[] {
  return query.toLowerCase().replaceAll('\\', '/').split(/\s+/).filter(Boolean);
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
