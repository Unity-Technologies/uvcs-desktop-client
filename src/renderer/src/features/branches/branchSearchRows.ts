import type { Branch } from '@shared/domain/branch';

export interface BranchGroup {
  title: string;
  branches: Branch[];
}

/** A line of the branch list: a group title, or a branch with its position among the branches (for the keyboard highlight). */
export type BranchSearchRow = { type: 'group'; title: string } | { type: 'branch'; branch: Branch; index: number };

/** What a branch list's filter looks through: a branch's name and comment. */
export function branchSearchTexts(branch: Branch): string[] {
  return [branch.name, branch.comment];
}

/** Every branch of the groups, in their order: what a branch list's filter looks through (`branchSearchTexts`). */
export function branchesOfGroups(groups: readonly BranchGroup[]): Branch[] {
  return groups.flatMap((group) => group.branches);
}

/**
 * The groups' rows, keeping the branches the filter found (`found`, told by name, so a branch read again is still
 * found). Empty groups are left out.
 */
export function branchSearchRows(groups: readonly BranchGroup[], found: readonly Branch[]): { rows: BranchSearchRow[]; branches: Branch[] } {
  const foundNames = new Set(found.map((branch) => branch.name));
  const rows: BranchSearchRow[] = [];
  const branches: Branch[] = [];
  for (const group of groups) {
    const matching = group.branches.filter((branch) => foundNames.has(branch.name));
    if (matching.length === 0) continue;
    rows.push({ type: 'group', title: group.title });
    for (const branch of matching) {
      rows.push({ type: 'branch', branch, index: branches.length });
      branches.push(branch);
    }
  }
  return { rows, branches };
}

/** Where the branches a list shows stand: still read, couldn't be read, or read (kept when a later read fails). */
export type BranchesRead = 'loading' | 'failed' | 'read';

export function branchesRead({ data, isError }: { data: unknown; isError: boolean }): BranchesRead {
  if (data !== undefined) return 'read';
  return isError ? 'failed' : 'loading';
}

/** What the branch list says when it shows no branch; null while the branches are still read. */
export function branchSearchEmptyText(query: string, read: BranchesRead): string | null {
  if (read === 'loading') return null;
  if (read === 'failed') return "Couldn't read the branches.";
  return query.trim() ? `No branches match “${query}”.` : 'No branches.';
}
