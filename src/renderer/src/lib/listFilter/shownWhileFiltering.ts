import type { FilterRun, ListFilter } from './listFilter';

/** What a filtered list shows: its rows, the query they were filtered by, and the list they came from. */
export interface Shown<T> {
  rows: readonly T[];
  query: string;
  filter: ListFilter<T>;
}

/**
 * What a list shows while `run` filters it: the rows the run found once it's done; until then, the rows the same list
 * showed last, so typing over a big list never flashes it; and a list that's new (read again, or another list) shows
 * unfiltered, never another list's rows, whose objects it may no longer hold.
 */
export function shownWhileFiltering<T>(run: FilterRun<T>, filter: ListFilter<T>, query: string, lastShown: Shown<T> | undefined): Shown<T> {
  if (run.done) return { rows: run.shown(), query, filter };
  if (lastShown?.filter === filter) return lastShown;
  return { rows: filter.rows, query: '', filter };
}
