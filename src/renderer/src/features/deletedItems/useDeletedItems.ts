import { useQuery } from '@tanstack/react-query';
import type { QueryFilter } from '@shared/domain/query';
import { api } from '../../api/client';
import { queryKeys } from '../../api/queryKeys';
import { SLOW_CHANGING_QUERY } from '../../app/queryClient';
import { usePlace } from '../../app/workspace/useWorkspace';
import { compactFilter } from '../../lib/compactFilter';

/** The deletions `filter` keeps. Only new changesets delete items, and those refresh it: focus never reads it again. */
export function useDeletedItems(filter: QueryFilter) {
  const place = usePlace();
  const query = compactFilter(filter);
  return useQuery({
    queryKey: queryKeys.inPlace(place, 'deletedItems', query),
    queryFn: () => api.deletedItems.list(place, query),
    placeholderData: (previous) => previous,
    ...SLOW_CHANGING_QUERY,
  });
}
