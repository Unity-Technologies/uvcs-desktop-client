import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { repositoryPlace } from '@shared/domain/place';
import { SLOW_CHANGING_QUERY } from '../../queryClient';
import { branchQuery } from '../../../features/branches/useBranches';
import { choicesAwaitReads, downloadSearchRow } from '../../../features/partialWorkspace/downloadSearch';
import { downloadRows, downloadSearchOf, rootStatus } from '../../../features/partialWorkspace/downloadTree';
import { downloadTreeReads } from '../../../features/partialWorkspace/downloadTreeReads';
import { useFolderListings } from '../../../features/partialWorkspace/useFolderListings';
import { repositoryFileSearchView, searchesFor } from '../../../features/repositoryFiles/repositoryFileSearch';
import { useRepositoryFileSearch } from '../../../features/repositoryFiles/useRepositoryFileSearch';
import { NEW_WORKSPACE_TREE, pickedPaths, pickTreeOf, type FolderPicks } from './pickFolders';

/**
 * What the New workspace dialog's folder page reads and shows: the tree of /main, read from the server a folder at a
 * time as it opens, with no workspace (a `cm ls` per folder, run outside every workspace: ARCHITECTURE.md "Places").
 * Nothing is read until the page shows (`shown`). The search reads the branch's head only once something is typed,
 * since most pick by opening folders, then lists the tree as any repository search does.
 */
export function useNewWorkspaceFolders(repository: string, picks: FolderPicks, query: string, shown: boolean) {
  const place = useMemo(() => repositoryPlace(repository), [repository]);
  const listings = useFolderListings(place, shown ? NEW_WORKSPACE_TREE : null, picks.expanded);
  const branchHead = useQuery({ ...branchQuery(place, NEW_WORKSPACE_TREE.branch), ...SLOW_CHANGING_QUERY, enabled: shown && searchesFor(query) }).data?.headChangeset;
  const searchOf = downloadSearchOf(NEW_WORKSPACE_TREE, branchHead);
  const search = repositoryFileSearchView(useRepositoryFileSearch(place, searchOf?.changeset ?? null, query), query, NEW_WORKSPACE_TREE.branch);

  const { listings: read, failures } = downloadTreeReads({ treeless: false, listings, loaded: [] });
  const tree = pickTreeOf(read);
  return {
    tree,
    status: rootStatus(tree, failures),
    failures,
    rows: downloadRows(tree, picks.choices, picks.expanded, failures),
    paths: pickedPaths(tree, picks.choices),
    awaitingReads: choicesAwaitReads(tree, picks.choices, failures),
    search,
    foundRows: new Map(search.rows.map((row) => [row.path, downloadSearchRow(row.path, tree, picks.choices, failures)])),
  };
}
