import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { suggestedBranchNaming, type BranchNaming } from '@shared/issueTrackers/branchIssues';
import type { IssueReferenceReader } from '@shared/issueTrackers/issueReferences';
import { useSession } from '../../workspace/sessionStore';
import { suggestionBranchesQuery } from './suggestionBranchesQuery';

/**
 * The habit the repository's branch names show (`suggestedBranchNaming`: `scm1234`), offered as a rule while the
 * repository keeps none (`wanted`). Reads every branch then, under the palette's key (`suggestionBranchesQuery`).
 */
export function useBranchNaming(wanted: boolean, issues: IssueReferenceReader | undefined): BranchNaming | null {
  const place = useSession((state) => state.place);
  const branches = useQuery(suggestionBranchesQuery(place, wanted)).data;
  return useMemo(() => {
    if (!wanted || !branches) return null;
    return suggestedBranchNaming(
      branches.map((branch) => branch.name),
      (name) => issues?.issueOfBranch(name) != null,
    );
  }, [branches, wanted, issues]);
}
