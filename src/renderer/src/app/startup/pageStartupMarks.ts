// Imported first by `main.tsx`, so it runs before the rest of the page's code: when it runs is when that code started,
// its bundle loaded and parsed (the start-up record's `codeStarted`). It imports nothing that runs.
import type { PageMarks } from './pageStartupReport';

const marks: PageMarks = { codeStarted: performance.now() };

/** The page reached `step` now; only its first time counts. Reading the clock is all it costs. */
export function markPageStartup(step: keyof PageMarks): void {
  marks[step] ??= performance.now();
}

/** The steps marked so far, in the page's time (`performance.now()`). */
export function pageStartupMarks(): PageMarks {
  return { ...marks };
}
