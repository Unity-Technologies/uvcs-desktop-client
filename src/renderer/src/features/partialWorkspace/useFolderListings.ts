import { useQueries } from '@tanstack/react-query';
import type { TreeItem, RepositoryTreePoint } from '@shared/domain/explorer';
import type { Place } from '@shared/domain/place';
import { repositoryListingQuery } from '../browseRepository/repositoryListing';
import type { FolderRead } from './downloadTreeReads';

const ROOT = '';
/** Stands in while there's no tree to list (the query is disabled then): a workspace on a shelve, or still loading. */
const NO_TREE: RepositoryTreePoint = { kind: 'changeset', changeset: -1 };

/**
 * The repository's side of a folder chooser: what the tree at `point` holds in the root and each open folder, one
 * `cm ls` per folder as it opens (the listing Browse repository reads), none while there's no point to read.
 */
export function useFolderListings(place: Place, point: RepositoryTreePoint | null, expanded: ReadonlySet<string>): FolderRead<readonly TreeItem[]>[] {
  const folders = [ROOT, ...expanded];
  const queries = useQueries({
    queries: folders.map((folder) => ({ ...repositoryListingQuery(place, point ?? NO_TREE, folder), enabled: point != null })),
  });
  return folders.map((folder, index) => folderRead(folder, queries[index]!));
}

export function folderRead<T>(folder: string, query: { data: T | undefined; isError: boolean }): FolderRead<T> {
  return { folder, data: query.data, failed: query.isError };
}
