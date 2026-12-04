import type { TextsOf } from '../lib/listFilter/filterTexts';
import { ListFilter, type FilterRequest } from '../lib/listFilter/listFilter';

/**
 * The rows a list shows for `request`, filtered at once: how a test checks what a list's filter keeps (its `textsOf`
 * and `alsoMatches`), through the same `ListFilter` the list's `useListFilter` runs.
 */
export function filteredNow<T>(rows: readonly T[], textsOf: TextsOf<T>, request: FilterRequest<T>): readonly T[] {
  const run = new ListFilter(rows, textsOf).start(request);
  run.step(() => false);
  return run.shown();
}
