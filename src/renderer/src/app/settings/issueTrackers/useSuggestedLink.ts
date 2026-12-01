import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useSession } from '../../workspace/sessionStore';
import { suggestedTrackerLink } from './connectFlow';
import { suggestionBranchesQuery } from './suggestionBranchesQuery';

/**
 * A tracker the repository's branch comments link to (`suggestedTrackerLink`): offered, never filled in. Reads every
 * branch, under the palette's key (`suggestionBranchesQuery`).
 */
export function useSuggestedLink() {
  const place = useSession((state) => state.place);
  const branches = useQuery(suggestionBranchesQuery(place, true)).data;
  return useMemo(() => (branches ? suggestedTrackerLink(branches.map((branch) => branch.comment ?? '')) : null), [branches]);
}
