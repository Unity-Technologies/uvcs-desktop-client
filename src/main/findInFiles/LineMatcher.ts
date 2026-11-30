// How Find in files matches a file's versions (`lineMatches`): in a worker thread in the app (`WorkerLineMatcher`), so
// a pattern that backtracks without end never holds the main process, and Stop ends it; in the process in tests.

import type { LineMatch } from '@shared/domain/findInFiles';
import type { FindOptions } from '@shared/textSearch';
import { lineMatches, type ReadVersion } from './lineMatches';

/** A file's versions to match, and how. */
export interface MatchRequest {
  versions: ReadVersion[];
  query: string;
  options: FindOptions;
  /** The most lines told (`lineMatches`' `maxLines`). */
  maxLines: number;
}

/**
 * How matching a file ended: its lines; `stopped` when its search stopped first; `tooSlow` past the time a file is
 * given (`MATCH_BUDGET_MS`), a pattern backtracking without end; `failed` when the matcher itself failed.
 */
export type MatchOutcome = { kind: 'matched'; lines: LineMatch[]; capped: boolean } | { kind: 'stopped' | 'tooSlow' | 'failed' };

export interface LineMatcher {
  /** Matches the file's versions, ending early as `signal` aborts. */
  match(request: MatchRequest, signal: AbortSignal): Promise<MatchOutcome>;
}

/** Matching in the process, at once: for tests, where no pattern backtracks for long. */
export const inProcessMatcher: LineMatcher = {
  match: async ({ versions, query, options, maxLines }, signal) => {
    if (signal.aborted) return { kind: 'stopped' };
    return { kind: 'matched', ...lineMatches(versions, query, options, maxLines) };
  },
};
