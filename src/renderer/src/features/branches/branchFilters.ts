import type { Branch } from '@shared/domain/branch';
import type { QueryFilter } from '@shared/domain/query';
import { pickedOwners, type PeoplePick } from '../../lib/peopleFilter';
import { dateBoundsOf, type DateRange } from '../../lib/dateRange';
import { userFilterTexts } from '../../lib/userName';

interface BranchesQueryFilters {
  since: DateRange;
  /** The people picked, once picking paused (`PICKING_PAUSE_MS`). */
  people: PeoplePick;
  showHidden: boolean;
}

/** What Branches asks `cm find branch` for: the time range, the people picked and the hidden ones; the text is matched locally. */
export function branchesQuery({ since, people, showHidden }: BranchesQueryFilters, today = new Date()): QueryFilter {
  return { ...dateBoundsOf(since, today), owners: pickedOwners(people), includeHidden: showHidden };
}

/** What a branch's row shows, which the Branches view's filter looks through, and the `br:` suggestions too. */
export function branchFilterTexts(branch: Pick<Branch, 'name' | 'comment' | 'owner'>): string[] {
  return [branch.name, branch.comment, ...userFilterTexts(branch.owner)];
}
