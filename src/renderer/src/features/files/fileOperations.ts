import { workspacePlace } from '@shared/domain/place';
import type { RevisionType, TreeItem } from '@shared/domain/explorer';
import { api } from '../../api/client';
import { openFile } from '../../components/externalApps/externalAppOperations';
import { runAction } from '../../app/operations/runOperation';
import { isAffectedByPendingChangeEdit } from '../../app/refresh/refreshScopes';
import { fileNameOf } from '../../lib/text';
import { TRASH_NAME } from '../../lib/platform';
import { choose } from '../../ui/dialog/choose';
import { prompt } from '../../ui/dialog/prompt';
import { absolutePath, deletePrivateFiles } from '../pendingChanges/pendingChangeOperations';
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
 * Deletes controlled items from version control (`cm remove`), from disk too unless the user keeps them there, and
 * moves private ones to the trash. An item moved on disk is removed where the workspace's tree holds it
 * (`loadedPath`), which leaves it on disk, then sent to the trash when deleted from disk.
 */
export async function deleteItems(workspacePath: string, items: TreeItem[]): Promise<void> {
  const privateItems = items.filter((item) => item.isPrivate);
  const controlled = items.filter((item) => !item.isPrivate);
  const movedOnDisk = controlled.filter((item) => item.loadedPath !== undefined);
  if (privateItems.length > 0) await deletePrivateFiles(workspacePath, privateItems);
  if (controlled.length === 0) return;

  const choice = await choose({
    ...deleteQuestion(controlled, movedOnDisk),
    choices: [{ value: 'fromDisk', label: 'Delete from disk' }, { value: 'keepOnDisk', label: 'Keep on disk' }],
    danger: true,
  });
  if (!choice) return;

  const keepOnDisk = choice === 'keepOnDisk';
  await runAction(workspacePlace(workspacePath), "Couldn't delete the items", async () => {
    await api.pendingChanges.remove(workspacePath, controlled.map((item) => item.loadedPath ?? item.path), { keepOnDisk });
    if (keepOnDisk) return;
    const trashed = movedOnDisk.filter((item) => !movedOnDisk.some((other) => item.path.startsWith(`${other.path}/`)));
    if (trashed.length > 0) await api.system.moveToTrash(trashed.map((item) => absolutePath(workspacePath, item.path)));
  }, isAffectedByPendingChangeEdit);
}

/** What Delete asks about the controlled items, `movedOnDisk` (renamed outside the app) among them. */
export function deleteQuestion(items: TreeItem[], movedOnDisk: TreeItem[]): { title: string; message: string } {
  const message = 'They are marked as deleted. Undo the change before checking in to get them back.';
  return {
    title: items.length === 1 ? `Delete ${items[0]!.name}?` : `Delete ${items.length} items?`,
    message: [message, movedToTrash(movedOnDisk)].filter(Boolean).join(' '),
  };
}

function movedToTrash(movedOnDisk: TreeItem[]): string | undefined {
  if (movedOnDisk.length === 0) return undefined;
  if (movedOnDisk.length === 1) return `Deleting from disk sends ${movedOnDisk[0]!.name} to the ${TRASH_NAME}.`;
  return `Deleting from disk sends the items renamed outside the app to the ${TRASH_NAME}.`;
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
