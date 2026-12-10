import type { FileNotUpdated, UpdateOutcome } from '@shared/domain/filesNotUpdated';
import type { BranchIncomingChanges, IncomingSummary, NothingDownloaded, PartialIncomingChanges, UpdateResolutions } from '@shared/domain/incoming';
import { spec } from '@shared/domain/specs';
import { ApiError, api } from '../../api/client';
import { navigation, useNavigation } from '../../app/navigation/navigationStore';
import { runOperation } from '../../app/operations/runOperation';
import { toastWithChanges } from '../../app/shell/switchToast';
import { isAffectedByCheckinOrUpdate } from '../../app/refresh/refreshScopes';
import { branchLabel } from '../../lib/branchLabels';
import { pluralize } from '../../lib/text';
import { useToastStore } from '../../ui/toast/toastStore';
import { useSuccessMomentStore } from '../pendingChanges/successMoment';
import { changesetsFrom, updatedMessage } from './updatedMessage';
import { askAboutFilesNotUpdated } from './FilesNotUpdatedDialog';
import { updateStoppedByConflicts, updateStoppedByReadOnlyXlinks } from './updateFailure';
import { conflictsIn, type PartialUpdateMerges, type PartialUpdateSelection } from './partialIncomingSelection';

/**
 * Updates to the incoming changesets (known not to collide with local changes), then says what came in and offers
 * to see it. Resolves to whether it updated.
 */
export async function updateToIncoming(workspacePath: string, incoming: BranchIncomingChanges, again?: () => unknown): Promise<boolean> {
  const updated = await runOperation({
    // The update a check-in catches up with first offers that whole check-in again (`OperationOptions.again`).
    again,
    title: 'Updating workspace',
    workspacePath,
    kind: 'update',
    run: (operationId) => api.workspaces.update(workspacePath, operationId),
    affects: isAffectedByCheckinOrUpdate,
    success: () => ({ title: updatedMessage(incoming), action: { label: 'View', run: () => viewIncoming(incoming) } }),
    onFailure: explainUpdateConflicts,
  });
  if (!updated) return false;
  showUpdatedMoment(workspacePath, incoming);
  await offerFilesNotUpdated(workspacePath, updated.notUpdated);
  return true;
}

/**
 * Updates a partial workspace to the items its branch head changes (`cm partial update`: an item changed both locally
 * and on the branch stops it, and leads to Incoming), then says how many came. Given a `selection`, it updates just
 * the paths it names (`partialUpdateSelection`) and counts what they bring; without one, every item. The files in
 * `merges` are merged as they say, with their local versions backed up; other conflicts aren't counted: they keep the
 * local version.
 * Resolves to whether it updated.
 */
export async function updatePartialToIncoming(workspacePath: string, incoming: PartialIncomingChanges, selection?: PartialUpdateSelection, merges?: PartialUpdateMerges): Promise<boolean> {
  const brought = selection?.brought ?? incoming.items;
  const { conflicts, resolutions } = merges ?? { conflicts: [], resolutions: {} };
  const itemCount = brought.length - conflictsIn(brought) + conflicts.length;
  const paths = selection === undefined || selection.paths === 'all' ? undefined : [...selection.paths];
  const updated = await runOperation({
    title: 'Updating workspace',
    workspacePath,
    kind: 'update',
    run: async (operationId) => {
      if (conflicts.length === 0) return { backupDirectory: null, ...(await api.workspaces.update(workspacePath, operationId, paths)) };
      return api.merge.updatePartialResolvingConflicts(workspacePath, { ...(paths && { paths }), conflicts, resolutions }, operationId);
    },
    affects: isAffectedByCheckinOrUpdate,
    success: ({ backupDirectory }) => ({
      title: `Updated ${pluralize(itemCount, 'item')} from ${branchLabel(incoming.branch)}`,
      action: backupDirectory ? { label: 'Show backups', run: () => void api.system.revealInFileManager(backupDirectory) } : undefined,
    }),
    onFailure: explainUpdateConflicts,
  });
  if (!updated) return false;
  showUpdatedMoment(workspacePath, { branch: incoming.branch, partial: true, headChangeset: incoming.headChangeset, itemCount });
  await offerFilesNotUpdated(workspacePath, updated.notUpdated, paths !== undefined);
  return true;
}

/**
 * The first update of a workspace that has downloaded nothing (`NothingDownloaded`): it brings the whole branch, up to
 * the head the check saw, then says so. Resolves to whether it updated.
 */
export async function updateToBranchHead(workspacePath: string, nothing: NothingDownloaded, again?: () => unknown): Promise<boolean> {
  const updated = await runOperation({
    again,
    title: 'Updating workspace',
    workspacePath,
    kind: 'update',
    run: (operationId) => api.workspaces.update(workspacePath, operationId),
    affects: isAffectedByCheckinOrUpdate,
    success: () => ({ title: `Updated to cs:${nothing.headChangeset}` }),
    onFailure: (error) => explainFirstUpdateConflicts(error, nothing.branch),
  });
  if (!updated) return false;
  showUpdatedMoment(workspacePath, nothing);
  await offerFilesNotUpdated(workspacePath, updated.notUpdated);
  return true;
}

/** Changes shows what the update brought until the next change, as it does after a check-in. */
export function showUpdatedMoment(workspacePath: string, summary: IncomingSummary): void {
  if (!summary.branch) return;
  if ('partial' in summary) {
    // A partial workspace loads no one changeset: the update brought items, not a range of changesets.
    if (summary.itemCount > 0) useSuccessMomentStore.getState().show(workspacePath, { verb: 'Updated to', changesetId: summary.headChangeset, detail: pluralize(summary.itemCount, 'item') });
    return;
  }
  // A first update brought the whole branch: its head, without counting the history it took to get there.
  if ('nothingDownloaded' in summary) return useSuccessMomentStore.getState().show(workspacePath, { verb: 'Updated to', changesetId: summary.headChangeset });
  if (summary.changesetCount === 0) return;
  const { loadedChangeset, headChangeset, changesetCount, countCapped, authors } = summary;
  useSuccessMomentStore.getState().show(workspacePath, {
    verb: 'Updated to',
    changesetId: headChangeset,
    fromChangeset: loadedChangeset,
    detail: changesetsFrom(changesetCount, countCapped, authors),
  });
}

/**
 * Shelves the locally changed files the branch deleted or moved, which block the update, then updates, writing the
 * user's merge of the files changed on both sides (`resolutions`; null while some wait: it stops before updating).
 * Changes offers the shelve back afterwards. Resolves to whether it shelved them.
 */
export async function shelveBlockedAndUpdate(workspacePath: string, incoming: BranchIncomingChanges, resolutions: UpdateResolutions | null): Promise<boolean> {
  const result = await runOperation({
    title: 'Shelving the blocking files and updating',
    workspacePath,
    kind: 'update',
    cancellable: false,
    run: (operationId) => api.merge.shelveBlockedAndUpdate(workspacePath, resolutions, operationId),
    // No `affects`: besides updating, it creates a shelve and the left changes that offer it back.
    success: ({ shelveId, count, updated }) =>
      updated
        ? {
            title: `${updatedMessage(incoming)} · ${pluralize(count, 'change')} shelved in shelve ${shelveId}`,
            action: { label: 'Restore in Changes', run: () => navigation.goToView('changes') },
          }
        : { title: `${pluralize(count, 'change')} shelved in shelve ${shelveId} · merge the remaining files to update` },
    onFailure: explainUpdateConflicts,
  });
  if (result?.updated) showUpdatedMoment(workspacePath, incoming);
  await offerFilesNotUpdated(workspacePath, result?.notUpdated);
  return result !== undefined;
}

/**
 * Updates past the read-only xlinks the update moves, which `cm update` won't move while anything is pending
 * (`ReadOnlyXlinkStop`): the changes go on a shelve, the workspace switches to its branch's head, and the shelve merges
 * back (`switchTo`, bringing them). A file that needs merging waits in the shelve, where the toast leads. Resolves to
 * whether it updated.
 */
export async function updateBringingChanges(workspacePath: string, incoming: BranchIncomingChanges): Promise<boolean> {
  const result = await runOperation({
    title: 'Updating workspace',
    workspacePath,
    kind: 'switch',
    // Once changes are shelved, stopping halfway would leave them in limbo.
    cancellable: false,
    run: (operationId) => api.workspaces.switchTo(workspacePath, spec.branch(incoming.branch), operationId, 'bring'),
    success: (brought) => toastWithChanges(brought, updatedMessage(incoming), true),
  });
  if (!result) return false;
  showUpdatedMoment(workspacePath, incoming);
  await offerFilesNotUpdated(workspacePath, result.notUpdated);
  return true;
}

/**
 * A first update stopped by files the workspace added (`cm update --dontmerge` stops at an added file or folder where
 * the branch has one, and at an added file in a folder the branch holds too): Incoming has nothing to merge them with,
 * since nothing was downloaded, so this says what to do with them and leads to Changes.
 */
function explainFirstUpdateConflicts(error: unknown, branch: string): boolean {
  if (!(error instanceof ApiError) || !updateStoppedByConflicts(error.command)) return false;
  const name = branchLabel(branch);
  useToastStore.getState().show({
    kind: 'error',
    title: `Couldn't download ${name}`,
    detail: 'Files you added stop the download. Shelve them or undo them, then update.',
    action: showsChanges() ? undefined : { label: 'Open Changes', run: () => navigation.goToView('changes') },
  });
  return true;
}

/** Changes is on screen, with no page over it. */
function showsChanges(): boolean {
  const { view, pages } = useNavigation.getState();
  return view === 'changes' && pages.length === 0;
}

/**
 * An update that stopped at local changes colliding with incoming ones, or at read-only xlinks it can't move while
 * anything is pending, leads to Incoming rather than to an error.
 */
export function explainUpdateConflicts(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false;
  if (updateStoppedByReadOnlyXlinks(error.command)) {
    useToastStore.getState().show({
      kind: 'error',
      title: 'Update needs your changes set aside',
      detail: "The branch moved a read-only xlink, which can't update while you have changes.",
      action: { label: 'Open Incoming', run: () => navigation.goToView('incoming') },
    });
    return true;
  }
  if (!updateStoppedByConflicts(error.command)) return false;
  useToastStore.getState().show({
    kind: 'error',
    title: 'Update needs your decision',
    detail: 'Some files you changed were also changed, moved or deleted on the branch.',
    action: { label: 'Open Incoming', run: () => navigation.goToView('incoming') },
  });
  return true;
}

function viewIncoming({ loadedChangeset, headChangeset, changesetCount }: BranchIncomingChanges): void {
  const target =
    changesetCount === 1
      ? ({ kind: 'changeset', changesetId: headChangeset } as const)
      : ({ kind: 'range', fromSpec: spec.changeset(loadedChangeset), toSpec: spec.changeset(headChangeset) } as const);
  const title = changesetCount === 1 ? `Changeset ${headChangeset}` : `Changesets ${loadedChangeset + 1} to ${headChangeset}`;
  navigation.openPage({ kind: 'diff', title, target });
}

/**
 * Updates the workspace, writing the user's merge of every file that changed both locally and on the branch, then
 * says what came in, with the local versions saved before at hand. Resolves to whether it updated.
 */
export async function updateResolvingConflicts(workspacePath: string, incoming: BranchIncomingChanges, resolutions: UpdateResolutions): Promise<boolean> {
  const result = await runOperation({
    title: 'Updating workspace',
    workspacePath,
    kind: 'update',
    run: (operationId) => api.merge.updateResolvingConflicts(workspacePath, resolutions, operationId),
    affects: isAffectedByCheckinOrUpdate,
    success: ({ backupDirectory }) => ({
      title: updatedMessage(incoming),
      action: backupDirectory ? { label: 'Show backups', run: () => void api.system.revealInFileManager(backupDirectory) } : undefined,
    }),
    onFailure: explainUpdateConflicts,
  });
  if (result) showUpdatedMoment(workspacePath, incoming);
  await offerFilesNotUpdated(workspacePath, result?.notUpdated);
  return result !== undefined;
}

/**
 * Shows the files an update or a switch couldn't write, if any, and takes the way out the user picks for the files
 * they checked: updating them again, which brings them once nothing holds them (and shows what still couldn't be
 * written); discarding the changes made here to them, then updating them; or Incoming. `onlyThem`, for a partial
 * workspace's update of the items the user picked: trying them all again updates just those files, not everything it
 * loads.
 */
export async function offerFilesNotUpdated(workspacePath: string, notUpdated: readonly FileNotUpdated[] | undefined, onlyThem = false): Promise<void> {
  if (!notUpdated?.length) return;
  const choice = await askAboutFilesNotUpdated(notUpdated);
  if (choice?.action === 'incoming') navigation.goToView('incoming');
  if (choice === undefined || choice.action === 'incoming') return;
  const leftAlone = leftAloneBy(notUpdated, choice.files, choice.action);
  const stillNotUpdated = (updated: UpdateOutcome): FileNotUpdated[] => uniqueByPath([...updated.notUpdated, ...leftAlone]);
  const updated = await runOperation({
    title: 'Updating workspace',
    workspacePath,
    kind: 'update',
    run: (operationId) =>
      choice.action === 'discard'
        ? discardChangesAndUpdate(workspacePath, operationId, choice.files)
        : api.workspaces.update(workspacePath, operationId, retriedPaths(notUpdated, choice.files, onlyThem)),
    affects: isAffectedByCheckinOrUpdate,
    success: (outcome) => (stillNotUpdated(outcome).length > 0 ? null : { title: 'Workspace is up to date' }),
    onFailure: explainUpdateConflicts,
  });
  if (updated) await offerFilesNotUpdated(workspacePath, stillNotUpdated(updated), onlyThem);
}

/** The files the way out doesn't update keep their old version: the unchecked ones, and those changed here on a retry. */
function leftAloneBy(notUpdated: readonly FileNotUpdated[], checked: readonly FileNotUpdated[], action: 'retry' | 'discard'): FileNotUpdated[] {
  const updated = new Set(checked.filter((file) => action === 'discard' || file.reason !== 'changedHere').map((file) => file.path));
  return notUpdated.filter((file) => !updated.has(file.path));
}

function uniqueByPath(files: readonly FileNotUpdated[]): FileNotUpdated[] {
  return [...new Map(files.map((file) => [file.path, file])).values()];
}

/**
 * The checked files, but those changed here: an update skips them again. Every other file checked, the workspace's
 * whole update instead, which brings only what's missing; a standard workspace updates its files one per command.
 */
function retriedPaths(notUpdated: readonly FileNotUpdated[], checked: readonly FileNotUpdated[], onlyThem: boolean): string[] | undefined {
  const retried = checked.filter((file) => file.reason !== 'changedHere');
  const all = notUpdated.filter((file) => file.reason !== 'changedHere');
  return !onlyThem && retried.length === all.length ? undefined : retried.map((file) => file.path);
}

/** Only a partial workspace skips a file changed here: undone, `cm partial update` brings its new version. */
async function discardChangesAndUpdate(workspacePath: string, operationId: string, files: readonly FileNotUpdated[]): Promise<UpdateOutcome> {
  await api.pendingChanges.undo(
    workspacePath,
    files.filter((file) => file.reason === 'changedHere').map((file) => file.path),
  );
  return api.workspaces.update(workspacePath, operationId, files.map((file) => file.path));
}
