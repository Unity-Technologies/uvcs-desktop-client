import type { BranchExplorerQuery } from '@shared/domain/branchExplorer';
import { dateBoundsOf, type DateRange } from '../../../lib/dateRange';
import { localDay } from '../../../lib/sincePresets';

/**
 * What the Branch Explorer asks the server for: the history within the range's days (all of it for "Any time"),
 * hidden branches only when shown. Coming back to the window re-reads a date range that reaches today, never all
 * history (on a big repository that is every changeset and merge) nor days that ended (Refresh does both).
 */
export function historyRead(dateRange: DateRange, showHiddenBranches: boolean, now = new Date()): { query: BranchExplorerQuery; rereadOnFocus: boolean } {
  const query = { ...dateBoundsOf(dateRange, now), includeHidden: showHiddenBranches };
  const ended = query.untilDate !== undefined && query.untilDate < localDay(now);
  return { query, rereadOnFocus: query.sinceDate !== undefined && !ended };
}
