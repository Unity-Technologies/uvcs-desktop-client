import { workspacePlace } from '@shared/domain/place';
import type { TreeItem } from '@shared/domain/explorer';
import { isWritable, repositoryLinkTo } from '../../app/links/linkTo';
import { navigation } from '../../app/navigation/navigationStore';
import { queryClient } from '../../app/queryClient';
import { workspaceInfoQuery } from '../../app/workspace/useWorkspace';
import type { MenuEntry } from '../../lib/actions';
import { groupedMenu } from '../../lib/menuGroups';
import { openOnDiskEntries } from '../../components/externalApps/openWithMenu';
import { toolsSubmenu } from '../../components/tools/toolsMenu';
import { toolSubject } from '../../components/tools/toolSubjects';
import { menuAction, menuSubmenu } from '../../components/menuWords';
import { formatCount } from '../../lib/text';
import { showInLocks } from '../locks/showInLocks';
import { itemPathPermissionsUnavailable, openItemPathPermissions } from '../permissions/openPermissions';
import type { PendingLocks } from '../pendingChanges/locks/pendingLocks';
import { filterRulesSubmenu, itemCopySubmenu } from '../pendingChanges/pendingChangeMenu';
import { absolutePath, undoChanges } from '../pendingChanges/pendingChangeOperations';
import {
  addItems,
  changeRevisionType,
  checkoutItems,
  createItem,
  deleteItems,
  renameItem,
  targetDirectoryFor,
} from './fileOperations';
import { cutAction, pasteAction } from './cutPasteActions';
import { checkinItems } from './filesCheckinOperation';
import { filesItemLink } from './filesItemLink';
import { fileMenuTargets, historyPageOf, itemViews } from './fileMenuTargets';
import type { FileView } from '../annotate/fileView';
import { showFileView, useFilesViewStore } from './filesViewStore';
import type { PendingChangesIndex } from './itemStatus';
import { isWorkspaceRoot } from './workspaceRoot';
import { listedItems } from './directoryListing';
import { editableXlinkOf, isUnderXlink, newXlinkDirectoryOf, unloadedXlinkOf, type XlinkSurroundings } from './xlinkItem';
import { createXlink, editXlink, loadXlinkFiles } from '../xlinks/xlinkOperations';
import { openChooseDownloads } from '../partialWorkspace/ChooseDownloadsDialog';
import { openRestoreDeleted } from '../deletedItems/RestoreDeletedDialog';
import { choosesDownloadsFor } from '../partialWorkspace/workspaceDownloads';
import { hotkey } from '../../lib/shortcutRegistry';

/** The keys of a file's actions, read when its menu or commands are built: a person may change some of them. */
export function fileShortcuts() {
  return {
    rename: hotkey('rename'),
    delete: hotkey('deleteFile'),
    newFile: hotkey('newFile'),
    newFolder: hotkey('newFolder'),
    history: hotkey('fileHistory'),
    annotate: hotkey('annotate'),
    showChanges: hotkey('listDiff'),
  };
}

/**
 * The file shown beside the tree as `view`, its diff or its annotations, and selected in the tree: from Go to file's
 * actions too, whose file the tree may not have selected.
 */
function showSelected(workspacePath: string, path: string, view: FileView): void {
  showFileView(view);
  useFilesViewStore.getState().requestReveal(workspacePlace(workspacePath), path);
}

/**
 * The link to an item, on what the workspace is on (`filesItemLink`), from the workspace's info its window already
 * read; none for an item no link names (private, under an xlink) or before the info is read.
 */
export function itemLinkText(workspacePath: string, item: TreeItem): string | null {
  const workspace = queryClient.getQueryData(workspaceInfoQuery(workspacePath).queryKey);
  const target = workspace ? filesItemLink(workspace, item) : null;
  return workspace && target && isWritable(target) ? repositoryLinkTo(workspace.repository, target) : null;
}

/** Where an item is as far as xlinks go, from what its window already read: the tree's listings, the workspace's repository. */
function xlinkSurroundingsOf(workspacePath: string, item: TreeItem, workspaceRepository: string | undefined): XlinkSurroundings {
  return {
    underXlink: isUnderXlink(item.path, (directory) => listedItems(workspacePath, directory)),
    workspaceRepository,
  };
}

/** Whether the item at `path` is added and not checked in yet. */
function isAdded(pendingChanges: PendingChangesIndex, path: string): boolean {
  return pendingChanges.changeAt(path)?.kinds.includes('added') ?? false;
}

/** Who may check in under the item's path, on every branch (a secured path). */
function pathPermissionsAction(workspacePath: string, item: TreeItem) {
  const unavailable = itemPathPermissionsUnavailable(workspacePath, item.repository);
  return menuAction('pathPermissions', () => openItemPathPermissions(workspacePath, item.path), { disabled: Boolean(unavailable), disabledReason: unavailable });
}

/** The context menu of the selected items in the Files view; `locks` left out where they aren't read (Go to file). */
export function fileMenu(workspacePath: string, items: TreeItem[], pendingChanges: PendingChangesIndex, locks: PendingLocks = new Map()): MenuEntry[] {
  if (items.length === 0) return [];

  const single = items.length === 1 ? items[0]! : null;
  const lock = single ? locks.get(single.path) : undefined;
  const keys = fileShortcuts();
  const { privateItems, checkoutCandidates, checkinable, undoable, typedFiles } = fileMenuTargets(items, pendingChanges);
  const views = single && itemViews(single, pendingChanges);
  const directory = targetDirectoryFor(single ?? undefined);
  const workspace = queryClient.getQueryData(workspaceInfoQuery(workspacePath).queryKey);
  const surroundings = single && xlinkSurroundingsOf(workspacePath, single, workspace?.repository);
  const xlinkDirectory = single && surroundings && newXlinkDirectoryOf(single, surroundings, workspace?.kind);
  const editedXlink = single && surroundings && editableXlinkOf(single, surroundings);
  const unloadedXlink =
    single && surroundings && unloadedXlinkOf(single, surroundings, { added: isAdded(pendingChanges, single.path), listedItems: listedItems(workspacePath, single.path), workspaceKind: workspace?.kind });
  const choosesDownloads =
    single && surroundings && choosesDownloadsFor({ ...single, added: isAdded(pendingChanges, single.path) }, surroundings, workspace?.kind);
  // The workspace root can't be renamed or deleted from here.
  const hasRoot = items.some(isWorkspaceRoot);

  return groupedMenu([
    privateItems.length > 0 &&
      menuAction('add', () => void addItems(workspacePath, privateItems), {
        label: privateItems.some((item) => item.itemType === 'directory') ? 'Add to version control (recursively)' : 'Add to version control',
      }),
    checkoutCandidates.length > 0 && menuAction('checkout', () => void checkoutItems(workspacePath, checkoutCandidates)),
    checkinable.length > 0 && menuAction('checkin', () => void checkinItems(workspacePath, checkinable, pendingChanges.changes), { label: 'Check in…' }),
    unloadedXlink && menuAction('loadXlink', () => void loadXlinkFiles(workspacePath, unloadedXlink.path)),
    single && menuAction('newFile', () => void createItem(workspacePath, directory, 'file'), { shortcut: keys.newFile }),
    single && menuAction('newFolder', () => void createItem(workspacePath, directory, 'directory'), { shortcut: keys.newFolder }),
    xlinkDirectory !== null && menuAction('newXlink', () => createXlink(workspacePath, xlinkDirectory)),
    single && choosesDownloads && menuAction('chooseDownloads', () => openChooseDownloads(workspacePath, single.path)),
    single?.itemType === 'directory' && menuAction('restoreDeleted', () => openRestoreDeleted(workspacePath, single.path)),
    single && views?.changes && menuAction('changes', () => showSelected(workspacePath, single.path, 'diff'), { shortcut: keys.showChanges }),
    single && views?.history && menuAction('history', () => navigation.openPage(historyPageOf(single)), { shortcut: keys.history }),
    single && views?.annotate && menuAction('annotate', () => showSelected(workspacePath, single.path, 'annotate'), { shortcut: keys.annotate }),
    lock ? menuAction('showInLocks', () => showInLocks(workspacePath, lock)) : menuAction('locks', () => navigation.goToView('locks')),
    ...(single ? openOnDiskEntries({ path: absolutePath(workspacePath, single.path), isFolder: single.itemType === 'directory' }) : []),
    toolsSubmenu(workspacePlace(workspacePath), items.map((item) => toolSubject.item(absolutePath(workspacePath, item.path)))),
    // Cut and Paste move items into another folder.
    !hasRoot && cutAction(workspacePath, items),
    itemCopySubmenu(workspacePath, items.map((item) => item.path), single ? itemLinkText(workspacePath, single) : null),
    pasteAction(workspacePath, items),
    single && !hasRoot && views?.byPath && menuAction('rename', () => void renameItem(workspacePath, single), { shortcut: keys.rename }),
    editedXlink && menuAction('editXlink', () => void editXlink(workspacePath, editedXlink, isAdded(pendingChanges, editedXlink.path))),
    typedFiles.length > 0 &&
      menuSubmenu('revisionType', [
        { id: 'type.bin', label: 'Binary', run: () => void changeRevisionType(workspacePath, typedFiles, 'bin') },
        { id: 'type.txt', label: 'Text', run: () => void changeRevisionType(workspacePath, typedFiles, 'txt') },
      ]),
    !hasRoot && filterRulesSubmenu(workspacePath, items.map((item) => item.path)),
    single && !single.isPrivate && views?.byPath && pathPermissionsAction(workspacePath, single),
    undoable.length > 0 &&
      menuAction('undo', () => void undoChanges(workspacePath, undoable), {
        label: undoable.length === 1 ? 'Undo changes…' : `Undo ${undoable.length} changes…`,
      }),
    !hasRoot &&
      menuAction('delete', () => void deleteItems(workspacePath, items), {
        label: single ? 'Delete…' : `Delete ${formatCount(items.length)} items…`,
        shortcut: keys.delete,
      }),
  ]);
}
