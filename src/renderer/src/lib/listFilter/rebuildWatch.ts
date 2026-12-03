/** How many renders in a row may make a list's filter again for the same rows before its inputs are taken as unstable. */
export const REBUILDS_BEFORE_WARNING = 5;

/**
 * Tells when a list's filter is made again render after render for the same rows: its `rows` array, `textsOf` or
 * `alsoMatches` is new on every render (an inline `?? []`, a function made in the render), so every render works every
 * row's text out again, and a big list may never finish filtering. A list read again (other rows) or a filter that
 * changed once (the labels arrived) isn't counted. The console warns about it.
 */
export class RebuildWatch<T> {
  private lastRows: readonly T[] | undefined;
  private rebuilds = 0;

  /** A render committed with `rows`, its filter made again or not; true the one time that happened too often. */
  committed(rows: readonly T[], filterIsNew: boolean): boolean {
    const sameRows = this.lastRows !== undefined && holdTheSame(this.lastRows, rows);
    this.rebuilds = filterIsNew && sameRows ? this.rebuilds + 1 : 0;
    this.lastRows = rows;
    return this.rebuilds === REBUILDS_BEFORE_WARNING;
  }
}

function holdTheSame<T>(before: readonly T[], now: readonly T[]): boolean {
  return before === now || (before.length === now.length && before.every((row, index) => row === now[index]));
}
