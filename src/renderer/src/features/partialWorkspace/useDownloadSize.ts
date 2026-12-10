import { useQuery } from '@tanstack/react-query';
import type { TreeItem } from '@shared/domain/explorer';
import type { RepositoryPlace } from '@shared/domain/place';
import type { PartialRule } from '@shared/domain/workspace';
import { api } from '../../api/client';
import { queryKeys } from '../../api/queryKeys';
import { IMMUTABLE_QUERY } from '../../app/queryClient';
import { useSettledValue } from '../../lib/useSettled';
import { downloadedPaths, downloadSizeOf, readsTreeSize, sizeFromListings, type DownloadSize } from './downloadSize';

/**
 * The size of what Apply downloads from the tree at `changeset`: summed from the folder listings when it downloads
 * only files they list; else read from the whole tree's listing, the one the search reads, once the picks stay put.
 */
export function useDownloadSize(
  rules: readonly PartialRule[],
  listings: ReadonlyMap<string, readonly TreeItem[]>,
  place: RepositoryPlace,
  changeset: number | null,
): DownloadSize {
  const paths = downloadedPaths(rules);
  const fromListings = sizeFromListings(paths, listings);
  const key = paths.join('\n');
  const settled = useSettledValue(paths, key);
  const reads = readsTreeSize(paths, fromListings, changeset);
  const read = useQuery({
    queryKey: queryKeys.inPlace(place, 'filesSize', changeset, settled),
    queryFn: () => api.explorer.sizeOfRepositoryPaths(place, changeset!, settled),
    enabled: reads && settled.length > 0,
    staleTime: Infinity,
    meta: IMMUTABLE_QUERY,
  });
  // `settled` holds the paths of the last key that stayed put: the read is of the picks now only when they match.
  return downloadSizeOf(fromListings, reads ? { current: settled.join('\n') === key, data: read.data, failed: read.isError } : null);
}
