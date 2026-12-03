import type { FilterRun, ListFilter } from './listFilter';

/** How many renders in a row may filter a list anew, for the same rows and query, before its inputs are taken as unstable. */
export const REBUILDS_BEFORE_WARNING = 5;

/**
 * Tells when a list is filtered anew render after render with nothing changed: the same rows (by identity) and the same
 * query, yet a new filter (its `rows` array or `textsOf` is new on every render: an inline `?? []` or `.map`, a
 * function made in the render) or a new run (its `alsoMatches` is). Every render then works the rows out again, and a
 * big list may never finish filtering. A list read again (other rows), a query typed, or a filter that changed once
 * (the labels arrived, a chip ticked) isn't counted. The console warns about it.
 */
export class RebuildWatch<T> {
  private last: { filter: ListFilter<T>; run: FilterRun<T>; query: string } | undefined;
  private rebuilds = 0;

  /** A render committed filtering with `filter` and `run` for `query`; true the one time that happened too often. */
  committed(filter: ListFilter<T>, run: FilterRun<T>, query: string): boolean {
    const last = this.last;
    this.last = { filter, run, query };
    const anew = last !== undefined && last.query === query && (last.filter !== filter ? holdTheSame(last.filter.rows, filter.rows) : last.run !== run);
    this.rebuilds = anew ? this.rebuilds + 1 : 0;
    return this.rebuilds === REBUILDS_BEFORE_WARNING;
  }
}

function holdTheSame<T>(before: readonly T[], now: readonly T[]): boolean {
  return before === now || (before.length === now.length && before.every((row, index) => row === now[index]));
}
