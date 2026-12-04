import type { FilterRun, ListFilter } from './listFilter';

/** What a filtered list shows: its rows, the query they were filtered by, and the list they came from. */
export interface Shown<T> {
  rows: readonly T[];
  query: string;
  filter: ListFilter<T>;
}

/**
 * What a list shows while `run` filters it: the rows the run found once it's done; until then, what it showed last
 * while that's the same list, so typing over a big list never flashes it, or the same query over the list read again,
 * so a refresh never flashes the whole list (the rows kept may be the objects read before, for the few frames the
 * pass takes); and otherwise the new list unfiltered, never the rows another query found.
 */
export function shownWhileFiltering<T>(run: FilterRun<T>, filter: ListFilter<T>, query: string, lastShown: Shown<T> | undefined): Shown<T> {
  if (run.done) return { rows: run.shown(), query, filter };
  if (lastShown && (lastShown.filter === filter || lastShown.query === query)) return lastShown;
  return { rows: filter.rows, query: '', filter };
}
