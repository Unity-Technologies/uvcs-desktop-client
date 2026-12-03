import { useDeferredValue, useEffect, useMemo, useReducer, useRef } from 'react';
import { ListFilter, type FilterRun } from './listFilter';
import type { TextsOf } from './filterTexts';
import { RebuildWatch } from './rebuildWatch';
import { shownWhileFiltering, type Shown } from './shownWhileFiltering';
import { SLICE_MS, stopAfter } from './slices';

export interface ListFilterResult<T> {
  /** The rows to show, in the list's order: the list itself while nothing filters it. */
  shown: readonly T[];
  /** The query `shown` was filtered by, for `HighlightQuery` and the empty states: it lags the field while a big list is filtered. */
  shownQuery: string;
}

/**
 * Filters a list as its filter field is typed in, the one way every list filters (docs/architecture/lists.md
 * "Filters"): from ten rows to a million, typing never waits for the list. The field shows each key at once, and the
 * list follows (`useDeferredValue`); a list too big to filter within a slice (`SLICE_MS`) is filtered a slice at a
 * time between frames, showing the rows it had until the new ones are ready (`shownWhileFiltering`). Each row's text
 * is lower-cased once per list, by the first pass that needs it (`ListFilter`).
 *
 * `rows`, `textsOf` and `alsoMatches` are kept between renders (a module-level constant or function, `useMemo`,
 * `useCallback`): a new one works every row's text out again, or looks at every row again. The console warns when
 * they aren't (`RebuildWatch`).
 */
export function useListFilter<T>(rows: readonly T[], textsOf: TextsOf<T>, query: string, alsoMatches?: (row: T) => boolean): ListFilterResult<T> {
  const filter = useMemo(() => new ListFilter(rows, textsOf), [rows, textsOf]);
  const wanted = useDeferredValue(query);
  const run = useMemo(() => {
    const started = filter.start({ query: wanted, alsoMatches });
    // Most lists finish here, in the render that asked: no frame shows the old rows.
    started.step(stopAfter(SLICE_MS, () => performance.now()));
    return started;
  }, [filter, wanted, alsoMatches]);
  const [, showFinished] = useReducer((renders: number) => renders + 1, 0);
  useEffect(() => (run.done ? undefined : finishInSlices(run, showFinished)), [run]);
  useWarnWhenRebuiltEveryRender(filter);

  const lastShown = useRef<Shown<T> | undefined>(undefined);
  const shown = shownWhileFiltering(run, filter, wanted, lastShown.current);
  useEffect(() => {
    lastShown.current = shown;
  });
  return { shown: shown.rows, shownQuery: shown.query };
}

/** Steps `run` a slice per task until it's done, then calls `onDone`; the cleanup it returns abandons it. */
function finishInSlices<T>(run: FilterRun<T>, onDone: () => void): () => void {
  const channel = new MessageChannel();
  channel.port1.onmessage = () => {
    if (run.step(stopAfter(SLICE_MS, () => performance.now()))) onDone();
    else channel.port2.postMessage(undefined);
  };
  channel.port2.postMessage(undefined);
  return () => channel.port1.close();
}

/** Warns in the console when every render makes `filter` again for the same rows (`RebuildWatch`). */
function useWarnWhenRebuiltEveryRender<T>(filter: ListFilter<T>): void {
  const watch = useRef<{ filter: ListFilter<T>; rebuilds: RebuildWatch<T> } | undefined>(undefined);
  useEffect(() => {
    const last = watch.current;
    const rebuilds = last?.rebuilds ?? new RebuildWatch<T>();
    watch.current = { filter, rebuilds };
    if (rebuilds.committed(filter.rows, last !== undefined && last.filter !== filter)) {
      console.warn('[list filter] A list filter is made again on every render: keep its rows, textsOf and alsoMatches the same between renders (useMemo, useCallback).');
    }
  });
}
