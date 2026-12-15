// The servers a user marked as favorites (`acme@unity`, `acme@cloud`, `local`, `build:8087`), kept in the app's own
// settings (`AppSettings.favoriteOrganizations`). The home sidebar lists them first, so someone in dozens of
// organizations keeps the ones they use in sight (docs/features/accounts.md "Home").

/** Whether the server is among the favorites, whatever its case: `cm` and links may write `Acme@unity` or `acme@unity`. */
export function isFavoriteServer(favorites: readonly string[], server: string): boolean {
  return favorites.some((favorite) => sameServer(favorite, server));
}

/** The favorites with the server added (once) or removed. */
export function withFavoriteServer(favorites: readonly string[], server: string, favorite: boolean): string[] {
  const others = favorites.filter((listed) => !sameServer(listed, server));
  return favorite ? [...others, server] : others;
}

function sameServer(a: string, b: string): boolean {
  return a.localeCompare(b, undefined, { sensitivity: 'accent' }) === 0;
}
