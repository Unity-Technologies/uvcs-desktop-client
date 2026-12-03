import { useDeferredValue, useEffect, useMemo, useReducer, useRef } from 'react';
import { ListFilter, type FilterRun } from './listFilter';
import type { TextsOf } from './filterTexts';
import { SLICE_MS, stopAfter, stopOnceEveryFewRows } from './slices';

export interface ListFilterResult<T> {
  /** The rows to show, in the list's order: the list itself while nothing filters it. */
  shown: readonly T[];
  /** The query `shown` was filtered by, for `HighlightQuery`: it lags the field while a big list is filtered. */
  shownQuery: string;
}

interface Shown<T> {
  rows: readonly T[];
  query: string;
}

/**
 * Filters a list as its filter field is typed in, the one way every list filters (docs/architecture/lists.md
 * "Filters"): from ten rows to a million, typing never waits for the list. The field shows each key at once, and the
 * list follows (`useDeferredValue`); a list too big to filter within a slice (`SLICE_MS`) is filtered a slice at a
 * time between frames, showing the rows it had until the new ones are ready. Each row's text is lower-cased once per
 * list (`ListFilter`), ahead of time while the window is idle.
 *
 * `textsOf` and `alsoMatches` are kept between renders (a module-level function, or `useCallback`): a new `textsOf`
 * works every row's text out again, and a new `alsoMatches` looks at every row again.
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
  useEffect(() => buildTextsWhenIdle(filter), [filter]);

  const lastShown = useRef<Shown<T> | undefined>(undefined);
  const now = run.done ? { rows: run.shown(), query: wanted } : undefined;
  useEffect(() => {
    if (now) lastShown.current = now;
  });
  // While a big list is being filtered: what it showed, or, the first time, the list unfiltered.
  const shown = now ?? lastShown.current ?? { rows, query: '' };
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

/** Lower-cases every row's text while the window has nothing else to do, so the first keystroke rarely waits. */
function buildTextsWhenIdle<T>(filter: ListFilter<T>): () => void {
  let handle = requestIdleCallback(function buildSome(deadline) {
    if (!filter.texts.buildSome(stopOnceEveryFewRows(() => deadline.timeRemaining() <= 0))) handle = requestIdleCallback(buildSome);
  });
  return () => cancelIdleCallback(handle);
}
