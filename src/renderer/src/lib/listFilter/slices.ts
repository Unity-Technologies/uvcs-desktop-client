/** How long one slice of filtering may hold the UI: half a frame at 60 Hz, leaving the rest for typing and drawing. */
export const SLICE_MS = 8;

// Reading the clock costs more than looking at a row: it's read once every this many rows.
const ROWS_BETWEEN_CLOCK_READS = 64;

/**
 * A `shouldStop` for `FilterRun.step` and `FilterTexts.buildSome` that says stop once `budgetMs` have gone by.
 * `now` is passed in so a test runs it on a clock of its own.
 */
export function stopAfter(budgetMs: number, now: () => number): () => boolean {
  const deadline = now() + budgetMs;
  return stopOnceEveryFewRows(() => now() >= deadline);
}

/** A `shouldStop` that asks `isOver` (which reads a clock) only every few rows. */
export function stopOnceEveryFewRows(isOver: () => boolean): () => boolean {
  let rows = 0;
  return () => ++rows % ROWS_BETWEEN_CLOCK_READS === 0 && isOver();
}
