import { workspacePlace } from '@shared/domain/place';
import type { RevisionType, TreeItem } from '@shared/domain/explorer';
import type { PendingChange } from '@shared/domain/pendingChanges';
import { api } from '../../api/client';
import { openFile } from '../../components/externalApps/externalAppOperations';
import { runAction } from '../../app/operations/runOperation';
import { isAffectedByPendingChangeEdit } from '../../app/refresh/refreshScopes';
import { fileNameOf } from '../../lib/text';
import { TRASH_NAME } from '../../lib/platform';
import { confirm } from '../../ui/dialog/confirm';
import { prompt } from '../../ui/dialog/prompt';
import { absolutePath, deletePrivateFiles } from '../pendingChanges/pendingChangeOperations';
import type { PendingChangesIndex } from './itemStatus';
import { listedItems } from './directoryListing';
import { useFilesViewStore } from './filesViewStore';
import { parentOf } from '../../lib/paths';
import { itemNameProblem } from './itemName';

/** Opens a file as its menu's first entry does: in the user's editor, or with its default app (`openFile`). */
export function openItem(workspacePath: string, item: Pick<TreeItem, 'path'>): void {
  void openFile(absolutePath(workspacePath, item.path));
}

/** Adds private items; directories are added with everything inside them. */
export function addItems(workspacePath: string, items: TreeItem[]): Promise<unknown> {
  const directories = items.filter((item) => item.itemType === 'directory').map((item) => item.path);
  const files = items.filter((item) => item.itemType !== 'directory').map((item) => item.path);

  return runAction(workspacePlace(workspacePath), "Couldn't add the items", async () => {
    if (directories.length > 0) await api.explorer.addRecursive(workspacePath, directories);
    if (files.length > 0) await api.pendingChanges.add(workspacePath, files);
  }, isAffectedByPendingChangeEdit);
}

export function checkoutItems(workspacePath: string, items: TreeItem[]): Promise<unknown> {
  return runAction(workspacePlace(workspacePath), "Couldn't check out the items", () =>
    api.pendingChanges.checkout(workspacePath, items.map((item) => item.path)),
    isAffectedByPendingChangeEdit,
  );
}

/**
 * Deletes controlled items from version control (`cm remove`) and moves private ones to the trash. `cm` lists a file
 * renamed outside the app as private at its new name, and refuses to remove it there: it is removed at its old name,
 * which leaves it private, then sent to the trash.
 */
export async function deleteItems(workspacePath: string, items: TreeItem[], pendingChanges: PendingChangesIndex): Promise<void> {
  const renamed = items.flatMap((item) => {
    const oldPath = item.isPrivate ? movedOnDiskFrom(pendingChanges.changeAt(item.path)) : undefined;
    return oldPath === undefined ? [] : [{ item, oldPath }];
  });
  const renamedItems = new Set(renamed.map((file) => file.item));
  const privateItems = items.filter((item) => item.isPrivate && !renamedItems.has(item));
  const controlled = items.filter((item) => !item.isPrivate);
  if (privateItems.length > 0) await deletePrivateFiles(workspacePath, privateItems);
  const asked = [...controlled, ...renamedItems];
  if (asked.length === 0) return;

  const confirmed = await confirm({ ...deleteQuestion(asked, [...renamedItems]), confirmLabel: 'Delete', danger: true });
  if (!confirmed) return;

  await runAction(workspacePlace(workspacePath), "Couldn't delete the items", async () => {
    await api.pendingChanges.remove(workspacePath, [...new Set([...controlled.map((item) => item.path), ...renamed.map((file) => file.oldPath)])]);
    if (renamed.length > 0) await api.system.moveToTrash(renamed.map((file) => absolutePath(workspacePath, file.item.path)));
  }, isAffectedByPendingChangeEdit);
}

function movedOnDiskFrom(change: PendingChange | undefined): string | undefined {
  return change?.kinds.includes('locallyMoved') ? change.oldPath : undefined;
}

/** What Delete asks about the controlled items, `renamed` (files renamed outside the app) among them. */
export function deleteQuestion(items: TreeItem[], renamed: TreeItem[]): { title: string; message: string } {
  const message = 'They are removed from disk and marked as deleted. Undo the change before checking in to get them back.';
  return {
    title: items.length === 1 ? `Delete ${items[0]!.name}?` : `Delete ${items.length} items?`,
    message: [message, renamedToTrash(renamed)].filter(Boolean).join(' '),
  };
}

function renamedToTrash(renamed: TreeItem[]): string | undefined {
  if (renamed.length === 0) return undefined;
  if (renamed.length === 1) return `${renamed[0]!.name} goes to the ${TRASH_NAME}.`;
  return `The files renamed outside the app go to the ${TRASH_NAME}.`;
}

export async function renameItem(workspacePath: string, item: TreeItem): Promise<void> {
  const parent = parentOf(item.path);
  const siblings = listedNames(workspacePath, parent).filter((name) => name !== item.name);
  const newName = await prompt({
    title: `Rename ${item.name}`,
    label: 'New name',
    initialValue: item.name,
    confirmLabel: 'Rename',
    validate: (name) => itemNameProblem(name, siblings, { allowFolders: false }),
  });
  if (!newName || newName === item.name) return;

  const newPath = parent ? `${parent}/${newName}` : newName;
  await runAction(workspacePlace(workspacePath), `Couldn't rename ${item.name}`, async () => {
    if (item.isPrivate) await api.explorer.renamePrivate(workspacePath, item.path, newPath);
    else await api.explorer.move(workspacePath, item.path, newPath);
    useFilesViewStore.getState().requestReveal(workspacePlace(workspacePath), newPath);
  });
}

/** Asks for a name and creates a new, added file or directory inside `directory` (`''` is the root). */
export async function createItem(workspacePath: string, directory: string, kind: 'file' | 'directory'): Promise<void> {
  const noun = kind === 'file' ? 'file' : 'folder';
  const siblings = listedNames(workspacePath, directory);
  const name = await prompt({
    title: `New ${noun}`,
    label: 'Name',
    description: `Created in /${directory} and added to version control.`,
    confirmLabel: `Create ${noun}`,
    validate: (typed) => itemNameProblem(typed, siblings, { allowFolders: true }),
  });
  if (!name) return;

  const path = directory ? `${directory}/${name}` : name;
  await runAction(workspacePlace(workspacePath), `Couldn't create ${fileNameOf(path)}`, async () => {
    await api.explorer.create(workspacePath, path, kind);
    useFilesViewStore.getState().requestReveal(workspacePlace(workspacePath), path);
  });
}

export function changeRevisionType(workspacePath: string, items: TreeItem[], type: RevisionType): Promise<unknown> {
  return runAction(workspacePlace(workspacePath), "Couldn't change the revision type", () =>
    api.explorer.changeRevisionType(workspacePath, items.map((item) => item.path), type),
  );
}

/** The names in a folder, as far as its listing is read. */
function listedNames(workspacePath: string, directory: string): string[] {
  return listedItems(workspacePath, directory)?.map((item) => item.name) ?? [];
}

/** The directory new items go into: the selected directory itself, or the parent of the selected file. */
export function targetDirectoryFor(item: TreeItem | undefined): string {
  if (!item) return '';
  return item.itemType === 'directory' ? item.path : parentOf(item.path);
}
