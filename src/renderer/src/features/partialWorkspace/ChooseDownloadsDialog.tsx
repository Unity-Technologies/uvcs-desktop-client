import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { repositoryPlace, workspacePlace } from '@shared/domain/place';
import { api } from '../../api/client';
import { queryKeys } from '../../api/queryKeys';
import { SLOW_CHANGING_QUERY } from '../../app/queryClient';
import { useWorkspaceInfoOf } from '../../app/workspace/useWorkspace';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/dialog/Dialog';
import { openDialog } from '../../ui/dialog/dialogStore';
import { Spinner } from '../../ui/Spinner';
import { branchQuery } from '../branches/useBranches';
import { repositoryFileSearchView } from '../repositoryFiles/repositoryFileSearch';
import { useRepositoryFileSearch } from '../repositoryFiles/useRepositoryFileSearch';
import { applyDownloads } from './applyDownloads';
import { DownloadPicker } from './DownloadPicker';
import { initialPicks, withCheckToggled, withExpandToggled, withFoundToggled, withRevealed } from './downloadPicks';
import { choicesAwaitReads, foldersAddedTo, foldersChoicesNeed, foldersOfResultsSoFar } from './downloadSearch';
import { downloadRules } from './downloadSelection';
import { downloadSummary } from './downloadSize';
import { downloadRows, downloadSearchOf, downloadTreeOf, downloadTreePoint, foldersToReadLoaded, rootStatus } from './downloadTree';
import { canApply, dataByFolder, downloadTreeReads, rootFailure } from './downloadTreeReads';
import { useDownloadSize } from './useDownloadSize';
import { folderRead, useFolderListings } from './useFolderListings';
import { chooseDownloadsNote } from './workspaceDownloads';
import styles from './ChooseDownloadsDialog.module.css';

const ROOT = '';

/**
 * Lets the user tick what a partial workspace downloads and untick what it removes, then applies it in one go. Opened
 * from an item (Files' menu), it starts with that item selected and the folders above it open.
 */
export function openChooseDownloads(workspacePath: string, initialPath?: string): void {
  openDialog((close) => <ChooseDownloadsDialog workspacePath={workspacePath} initialPath={initialPath} close={close} />);
}

function loadedInKey(workspacePath: string, folder: string) {
  return queryKeys.inWorkspace(workspacePath, 'partial', 'loadedIn', folder);
}

function ChooseDownloadsDialog({ workspacePath, initialPath, close }: { workspacePath: string; initialPath?: string; close: () => void }) {
  const queryClient = useQueryClient();
  const info = useWorkspaceInfoOf(workspacePath).data;
  const treePoint = info ? downloadTreePoint(info) : null;
  const place = useMemo(() => workspacePlace(workspacePath), [workspacePath]);
  const [picks, setPicks] = useState(() => initialPicks(initialPath));
  const { expanded, choices } = picks;
  const [applying, setApplying] = useState(false);
  const [query, setQuery] = useState('');

  // The search finds an item anywhere in the tree, as Files' search does, listing the whole tree only once the user types.
  const branchHead = useQuery({
    ...branchQuery(place, treePoint?.kind === 'branch' ? treePoint.branch : ''),
    ...SLOW_CHANGING_QUERY,
    enabled: treePoint?.kind === 'branch',
  }).data?.headChangeset;
  const searchOf = downloadSearchOf(treePoint, branchHead);
  const searchPlace = useMemo(() => repositoryPlace(info?.repository ?? ''), [info?.repository]);
  const search = repositoryFileSearchView(useRepositoryFileSearch(searchPlace, searchOf?.changeset ?? null, query, 'words'), query, searchOf?.name ?? '');
  const foundPaths = search.rows.map((row) => row.path);

  // Each result shows whether the workspace holds it, so the folders above the results have their loaded items read
  // (local). They're kept while the dialog is open, so typing on doesn't read them again as results come and go.
  // Updated while rendering, as React advises for state that follows other data: the set changes only when the
  // results bring a new folder.
  const [foldersOfResults, setFoldersOfResults] = useState<ReadonlySet<string>>(() => new Set());
  const foldersSoFar = foldersOfResultsSoFar(foldersOfResults, foundPaths);
  if (foldersSoFar !== foldersOfResults) setFoldersOfResults(foldersSoFar);

  // The folders the choices need read (`foldersChoicesNeed`), whether open or not, kept while the dialog is open: found
  // as the reads come, folder by folder, and updated while rendering, as for the results' folders.
  const [neededFolders, setNeededFolders] = useState<ReadonlySet<string>>(() => new Set());

  // The repository side: what the workspace's changeset (or branch) holds, folder by folder.
  const listingReads = useFolderListings(place, treePoint, new Set([...expanded, ...neededFolders]));

  // The workspace side: what it holds of each loaded folder. Whether a folder is loaded shows only once its parent is
  // read, so the folders to read come from what this dialog read so far; dropped as it closes (`gcTime` 0), they're
  // read afresh each time it opens, since applying changes them.
  const foldersShown = new Set([...expanded, ...foldersOfResults, ...neededFolders]);
  const loadedSoFar = dataByFolder(
    [ROOT, ...foldersShown].map((folder) => ({
      folder,
      data: queryClient.getQueryData<string[]>(loadedInKey(workspacePath, folder)),
      failed: false,
    })),
  );
  const loadedFolders = foldersToReadLoaded(downloadTreeOf(dataByFolder(listingReads), loadedSoFar), foldersShown);
  const loadedQueries = useQueries({
    queries: loadedFolders.map((folder) => ({
      queryKey: loadedInKey(workspacePath, folder),
      queryFn: () => api.workspaces.loadedIn(workspacePath, folder),
      staleTime: Infinity,
      gcTime: 0,
    })),
  });
  const { listings, loadedIn, failures } = downloadTreeReads({
    treeless: info != null && treePoint == null,
    listings: listingReads,
    loaded: loadedFolders.map((folder, index) => folderRead(folder, loadedQueries[index]!)),
  });

  const tree = downloadTreeOf(listings, loadedIn);
  const neededSoFar = foldersAddedTo(neededFolders, foldersChoicesNeed(tree, choices));
  if (neededSoFar !== neededFolders) setNeededFolders(neededSoFar);
  const status = rootStatus(tree, failures);
  const rows = downloadRows(tree, choices, expanded, failures);
  const rules = downloadRules(tree, choices);
  const downloadSize = useDownloadSize(rules, listings, searchPlace, searchOf?.changeset ?? null);

  const apply = async (): Promise<void> => {
    setApplying(true);
    const applied = await applyDownloads(workspacePath, rules, info?.kind);
    setApplying(false);
    if (applied) close();
  };

  return (
    <Dialog
      title="Choose what to download"
      description={chooseDownloadsNote(info?.kind)}
      width={640}
      onClose={close}
      footer={
        <>
          <span className={styles.summary}>
            {downloadSummary(rules, downloadSize.size)}
            {downloadSize.counting && <Spinner size={12} />}
          </span>
          <Button onClick={close}>Cancel</Button>
          <Button variant="primary" disabled={!canApply(rules, applying, choicesAwaitReads(tree, choices, failures))} onClick={() => void apply()}>
            Apply
          </Button>
        </>
      }
    >
      {status === 'loading' && (
        <div className={styles.message}>
          <Spinner size={14} />
        </div>
      )}
      {status === 'failed' && <div className={styles.message}>{rootFailure(failures)}</div>}
      {status === 'empty' && <div className={styles.message}>This repository holds no files yet.</div>}
      {status === 'ready' && (
        <DownloadPicker
          label="Choose what to download"
          rows={rows}
          tree={tree}
          choices={choices}
          failures={failures}
          selected={picks.selected}
          searchable={searchOf !== null}
          opensOnItem={initialPath !== undefined}
          query={query}
          onQueryChange={setQuery}
          search={search}
          frameClassName={styles.frame}
          onSelect={(path) => setPicks((current) => ({ ...current, selected: path }))}
          onToggleExpanded={(path) => setPicks((current) => withExpandToggled(current, path))}
          onToggleChecked={(path) => setPicks((current) => withCheckToggled(current, path, tree))}
          onToggleFound={(path, shown) => setPicks((current) => withFoundToggled(current, path, shown))}
          onReveal={(path) => setPicks((current) => withRevealed(current, path))}
        />
      )}
    </Dialog>
  );
}
