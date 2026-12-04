import { ArchiveRestore, FolderDown, RefreshCw, Search } from 'lucide-react';
import { NO_ROW_REVEAL, revealAsked, type RowReveal } from '../../ui/table/rowReveal';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { workspacePlace } from '@shared/domain/place';
import type { PendingChange } from '@shared/domain/pendingChanges';
import { invalidateWorkspace } from '../../app/queryClient';
import { useWorkspaceInfo, useWorkspacePath } from '../../app/workspace/useWorkspace';
import { selectAfterLeaving } from '../../app/navigation/leaveGuard';
import { useViewSelection } from '../../app/navigation/viewSelectionStore';
import { DetailsToggleButton } from '../../components/DetailsToggleButton';
import { ListWithDetails } from '../../components/ListWithDetails';
import { NoSelection } from '../../components/NoSelection';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { IconButton } from '../../ui/IconButton';
import { DetailsPanelSkeleton } from '../../ui/DetailsPanelSkeleton';
import { ViewHeader } from '../../ui/ViewHeader';
import { Stowable } from '../../ui/Stowable';
import { selectedFileDiffs } from '../../components/diffExpansion';
import { useCollapseWithHost, useDiffExpanded } from '../../components/diffExpansionStore';
import { LineLinksContext } from '../diff/viewer/lineLinks';
import { usePendingLocks } from '../pendingChanges/locks/usePendingLocks';
import { usePendingChanges } from '../pendingChanges/usePendingChanges';
import { useExpandedDirectories, useExpandedDirectoriesStore } from './expandedDirectoriesStore';
import { fileMenu } from './fileMenu';
import { useCutItems } from './cutItemsStore';
import { directoryListingQuery } from './directoryListing';
import { CutHint } from './CutHint';
import { openItem } from './fileOperations';
import { FILES_DETAILS_KEY, useFilesViewStore, useRevealRequest } from './filesViewStore';
import { FileTreeSkeleton, FileTreeTable } from './FileTreeTable';
import { FILE_TREE_WIDTH } from './fileTreeWidth';
import { ancestorsOf, buildFileTreeRows } from './fileTreeRows';
import { goToFile } from './GoToFileDialog';
import { ItemDetailsPane } from './ItemDetailsPane';
import { itemStatus, PendingChangesIndex } from './itemStatus';
import { useFileCommands } from './useFileCommands';
import { useCutPasteCommands } from './useCutPasteCommands';
import { useFilesItemLinks } from './useFilesItemLinks';
import { directoriesHoldingMoved, localMovesOf, withLocalMoves } from './localMoves';
import { useTreeListings } from './useTreeListings';
import { singleSelection } from '../../lib/selection';
import { alternativeKeys, hotkey } from '../../lib/shortcutRegistry';
import { isPlainKey } from '../../lib/shortcuts';
import { useShortcut } from '../../lib/useShortcut';
import { openRestoreDeleted } from '../deletedItems/RestoreDeletedDialog';
import { openChooseDownloads } from '../partialWorkspace/ChooseDownloadsDialog';
import { showsChooseDownloadsButton } from '../partialWorkspace/workspaceDownloads';
import { showsNothingDownloaded } from './nothingDownloaded';
import { WorkspaceRootDetails } from './WorkspaceRootDetails';
import { isWorkspaceRoot, workspaceRootItem } from './workspaceRoot';

const NO_CHANGES: PendingChange[] = [];

/** The workspace explorer: every file on disk with its version-control status. */
export function FilesView() {
  const workspacePath = useWorkspacePath();
  const { data: workspace } = useWorkspaceInfo();
  const [rootExpanded, setRootExpanded] = useState(true);
  const expanded = useExpandedDirectories(workspacePath);
  const { toggle, expand } = useExpandedDirectoriesStore();
  const { data: pendingChanges, dataUpdatedAt: pendingChangesUpdatedAt } = usePendingChanges();
  const [selection, setSelection] = useViewSelection('files');
  const [reveal, setReveal] = useState<RowReveal>(NO_ROW_REVEAL);
  const diffExpanded = useDiffExpanded();

  const pendingIndex = useMemo(() => new PendingChangesIndex(pendingChanges?.changes ?? []), [pendingChanges]);
  const localMoves = useMemo(() => localMovesOf(pendingChanges?.changes ?? NO_CHANGES), [pendingChanges]);
  const listed = useMemo(() => new Set([...expanded, ...directoriesHoldingMoved(localMoves, ['', ...expanded])]), [expanded, localMoves]);
  const listings = useTreeListings((directory) => directoryListingQuery(workspacePath, directory), listed);
  const { isLoadingRoot, error } = listings;
  const childrenByDirectory = useMemo(() => withLocalMoves(listings.childrenByDirectory, localMoves), [listings.childrenByDirectory, localMoves]);
  const locks = usePendingLocks(workspacePath, workspace?.repository, pendingChanges?.changes ?? NO_CHANGES, pendingChangesUpdatedAt);
  const root = useMemo(() => workspace && { item: workspaceRootItem(workspace), expanded: rootExpanded }, [workspace, rootExpanded]);
  const rows = useMemo(() => buildFileTreeRows({ childrenByDirectory, expanded, root }), [childrenByDirectory, expanded, root]);
  const selectedItems = useMemo(() => rows.filter((row) => selection.selected.has(row.item.path)).map((row) => row.item), [rows, selection]);
  const focused = rows.find((row) => row.item.path === selection.anchor)?.item;
  // Expanded, the file's diff in the details ends with the file: deleted, or the selection cleared by a refresh.
  useCollapseWithHost(selectedFileDiffs({ read: !isLoadingRoot, selected: selection.anchor !== null, itemType: focused?.itemType }));
  const focusedMenu = focused ? fileMenu(workspacePath, [focused], pendingIndex, locks) : [];
  const lineLinks = useFilesItemLinks(workspace, focused, pendingIndex);

  const revealRequest = useRevealRequest(workspacePlace(workspacePath));
  useEffect(() => {
    if (!revealRequest) return;
    const { path, selected = [path] } = revealRequest;
    expand(workspacePath, ancestorsOf(path));
    setSelection({ selected: new Set(selected), anchor: path });
    setReveal((previous) => revealAsked(previous, path));
    useFilesViewStore.getState().revealed(revealRequest);
  }, [revealRequest, expand, workspacePath]);

  const openGoToFile = useCallback(
    (query?: string) => void goToFile(workspacePath, query).then((path) => path && useFilesViewStore.getState().requestReveal(workspacePlace(workspacePath), path)),
    [workspacePath],
  );
  useFileCommands(workspacePath, selectedItems, pendingIndex, locks, openGoToFile);
  // ⌘F, where the legacy client finds files: Go to file's command runs its binding (⌘P), the tree its plain key (/).
  useShortcut(alternativeKeys('goToFile').filter((key) => !isPlainKey(key)), () => openGoToFile());
  useCutPasteCommands(workspacePath, selectedItems);
  const cutItems = useCutItems(workspacePath);
  const cutPaths = useMemo(() => new Set(cutItems.map((item) => item.path)), [cutItems]);

  const selectFolder = (path: string): void => {
    selectAfterLeaving(selection, singleSelection(path), setSelection);
    setReveal((previous) => revealAsked(previous, path));
  };

  const header = (
    <ViewHeader
      title="Files"
      detailsToggle={<DetailsToggleButton detailsKey={FILES_DETAILS_KEY} />}
      subtitle={workspacePath}
      actions={
        <>
          <IconButton icon={<Search size={14} />} label="Go to file" shortcut={hotkey('goToFile')} onClick={() => openGoToFile()} />
          <IconButton icon={<ArchiveRestore size={14} />} label="Restore deleted files" onClick={() => openRestoreDeleted(workspacePath)} />
          {showsChooseDownloadsButton(workspace?.kind) && (
            // Labeled, not an icon: in a partial workspace choosing what to download is how its files get there.
            <Button icon={<FolderDown size={14} />} onClick={() => openChooseDownloads(workspacePath)}>
              Choose what to download…
            </Button>
          )}
          <IconButton icon={<RefreshCw size={14} />} label="Refresh" shortcut={hotkey('refresh')} onClick={() => void invalidateWorkspace(workspacePath)} />
        </>
      }
    >
      {/* The row under the title is only there while items are cut. */}
      {cutItems.length > 0 && <CutHint workspacePath={workspacePath} />}
    </ViewHeader>
  );

  if (error) return <>{header}<EmptyState title="Couldn't list the workspace" description={error.message} /></>;

  return (
    <>
      <Stowable stowed={diffExpanded}>{header}</Stowable>
      <ListWithDetails
        detailsKey={FILES_DETAILS_KEY}
        widthLimits={FILE_TREE_WIDTH}
        sized="list"
        diffInDetails
        list={
          // The tree's own header over placeholder rows while the root is read: the layout never changes shape.
          isLoadingRoot ? (
            <FileTreeSkeleton />
          ) : showsNothingDownloaded(workspace?.kind, childrenByDirectory) ? (
            <EmptyState
              icon={<FolderDown size={24} />}
              title="Nothing downloaded yet"
              description="This workspace downloads only the folders and files you choose."
              action={<Button icon={<FolderDown size={14} />} onClick={() => openChooseDownloads(workspacePath)}>Choose what to download…</Button>}
            />
          ) : (
            <FileTreeTable
              rows={rows}
              selection={selection}
              onSelectionChange={(next) => selectAfterLeaving(selection, next, setSelection)}
              onToggleDirectory={(directory) => (directory === '' ? setRootExpanded((shown) => !shown) : toggle(workspacePath, directory))}
              onOpenFile={(item) => openItem(workspacePath, item)}
              contextMenu={(items) => fileMenu(workspacePath, items, pendingIndex, locks)}
              statusOf={(item) => itemStatus(item, pendingIndex)}
              lockOf={(item) => locks.get(item.path)}
              hasChangesInside={(directory) => pendingIndex.hasChangesInside(directory)}
              reveal={reveal}
              isCut={(item) => cutPaths.has(item.path)}
              onGoToFile={() => openGoToFile()}
            />
          )
        }
        details={
          isLoadingRoot ? (
            <DetailsPanelSkeleton />
          ) : focused && workspace && isWorkspaceRoot(focused) ? (
            <WorkspaceRootDetails workspace={workspace} menu={focusedMenu} />
          ) : focused ? (
            <LineLinksContext.Provider value={lineLinks}>
              <ItemDetailsPane
                place={workspacePlace(workspacePath)}
                item={focused}
                pendingIndex={pendingIndex}
                lock={locks.get(focused.path)}
                menu={focusedMenu}
                onSelectFolder={selectFolder}
                listings={childrenByDirectory}
              />
            </LineLinksContext.Provider>
          ) : (
            <NoSelection noun="file" />
          )
        }
      />
    </>
  );
}
