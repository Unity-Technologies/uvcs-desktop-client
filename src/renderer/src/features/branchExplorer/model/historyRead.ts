import type { BranchExplorerQuery } from '@shared/domain/branchExplorer';
import { dateBoundsOf, type DateRange } from '../../../lib/dateRange';

/**
 * What the Branch Explorer asks the server for: the history within the range's days (all of it for "Any time"),
 * hidden branches only when shown. Coming back to the window re-reads a date range, never all history: on a big
 * repository that is every changeset and merge (Refresh does it).
 */
export function historyRead(dateRange: DateRange, showHiddenBranches: boolean, now = new Date()): { query: BranchExplorerQuery; rereadOnFocus: boolean } {
  const query = { ...dateBoundsOf(dateRange, now), includeHidden: showHiddenBranches };
  return { query, rereadOnFocus: query.sinceDate !== undefined };
}
