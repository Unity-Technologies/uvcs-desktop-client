import { useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import type { Branch } from '@shared/domain/branch';
import { suggestedBranchNaming, type BranchNaming } from '@shared/issueTrackers/branchIssues';
import type { IssueReferenceReader } from '@shared/issueTrackers/issueReferences';
import { queryKeys } from '../../../api/queryKeys';
import { useSession } from '../../workspace/sessionStore';

/**
 * The habit the branch names the window already read show (`suggestedBranchNaming`: `scm1234`), offered as a rule
 * while the repository keeps none (`wanted`). Reads nothing: the Branches view, the switcher or the palette read them.
 */
export function useBranchNaming(wanted: boolean, issues: IssueReferenceReader | undefined): BranchNaming | null {
  const queryClient = useQueryClient();
  const place = useSession((state) => state.place);
  return useMemo(() => {
    if (!wanted || !place) return null;
    const lists = queryClient.getQueriesData<Branch[]>({ queryKey: queryKeys.inPlace(place, 'branches') });
    // Each list once per name: the view's and the switcher's hold the same branches.
    const names = new Set(lists.flatMap(([, branches]) => (Array.isArray(branches) ? branches.map((branch) => branch.name) : [])));
    return suggestedBranchNaming([...names], (name) => issues?.issueOfBranch(name) != null);
  }, [queryClient, place, wanted, issues]);
}
