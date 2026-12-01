import type { BranchExplorerQuery, GraphBranch, GraphChangeset } from '@shared/domain/branchExplorer';
import { addDays } from '@shared/calendarDays';

/**
 * Keeps the branches worth drawing: those with changesets in the loaded range, those created within it,
 * and every ancestor of them (so child lanes always hang from a visible parent).
 */
export function relevantBranches(branches: GraphBranch[], changesets: GraphChangeset[], { sinceDate, untilDate }: Pick<BranchExplorerQuery, 'sinceDate' | 'untilDate'>): GraphBranch[] {
  const byName = new Map(branches.map((branch) => [branch.name, branch]));
  const since = sinceDate ? localMidnight(sinceDate) : Number.NEGATIVE_INFINITY;
  const before = untilDate ? localMidnight(addDays(untilDate, 1)) : Number.POSITIVE_INFINITY;
  const kept = new Set<string>();

  const keepWithAncestors = (name: string): void => {
    let current = byName.get(name);
    while (current && !kept.has(current.name)) {
      kept.add(current.name);
      current = byName.get(current.parent);
    }
  };

  const createdInRange = (branch: GraphBranch): boolean => {
    const created = new Date(branch.date).getTime();
    return created >= since && created < before;
  };

  changesets.forEach((changeset) => keepWithAncestors(changeset.branch));
  branches.filter(createdInRange).forEach((branch) => keepWithAncestors(branch.name));

  return branches.filter((branch) => kept.has(branch.name));
}

// Days start where the user is, as the finds' bounds do (`roundTripDate`).
function localMidnight(day: string): number {
  return new Date(`${day}T00:00:00`).getTime();
}
