import { skipToken, type UseQueryOptions } from '@tanstack/react-query';
import type { Branch } from '@shared/domain/branch';
import type { Place } from '@shared/domain/place';
import { everyBranchQuery } from '../../commands/paletteQueries';

/**
 * The branches Settings suggests from: a branch naming rule (`useBranchNaming`) or the tracker the branch comments link
 * to (`useSuggestedLink`). Every branch, read as the palette reads it (`everyBranchQuery`), so a list the palette or a
 * comment's suggestions already read answers it with no command, and one read here answers them. Read only while
 * there's something to suggest (`wanted`) and a place is open.
 */
export function suggestionBranchesQuery(place: Place | null, wanted: boolean): UseQueryOptions<Branch[]> {
  if (!place) return { queryKey: ['suggestionBranches', 'noPlace'], queryFn: skipToken };
  return { ...everyBranchQuery(place), enabled: wanted };
}

