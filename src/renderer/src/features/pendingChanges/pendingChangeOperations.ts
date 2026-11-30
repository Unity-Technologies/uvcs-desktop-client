import { workspacePlace } from '@shared/domain/place';
import type { FilterRuleList, PendingChange } from '@shared/domain/pendingChanges';
import { api } from '../../api/client';
import { openFile } from '../../components/externalApps/externalAppOperations';
import { navigation } from '../../app/navigation/navigationStore';
import { runAction, runOperation, runVoidAction } from '../../app/operations/runOperation';
import { isAffectedByPendingChangeEdit, isAffectedByRecordedMove, isAffectedByShelving } from '../../app/refresh/refreshScopes';
import { TRASH_NAME } from '../../lib/platform';
import { withMetas } from '../../lib/unityMetaPairs';
import { fileNameOf, formatCount, pluralize } from '../../lib/text';
import { confirm } from '../../ui/dialog/confirm';
import { toast } from '../../ui/toast/toastStore';
import { canBeDeleted, existsOnDisk, hasContentChanges, hasRevisions, isControlled, isShelvable } from './changeCategories';
import type { MatchSide } from './moveMatches';
import { matchedMessage } from './moveMatchWords';
import { pickMoveMatch } from './MoveMatchDialog';
import { askUndoChanges } from './UndoChangesDialog';
import { askFilterRules } from './FilterRulesDialog';
import { BACKUP_SHELVE_COMMENT } from './undoPlan';

/** The item's path on disk; the empty path is the workspace folder itself (the Files tree's root row). */
export function absolutePath(workspacePath: string, relativePath: string): string {
  if (relativePath === '') return workspacePath;
  const separator = workspacePath.includes('\\') ? '\\' : '/';
  return `${workspacePath}${separator}${relativePath.split('/').join(separator)}`;
}

/** The menu entry that undoes `count` changes: "Undo changes…" for one, "Undo 3 changes…" for several. */
export function undoChangesLabel(count: number): string {
  return count === 1 ? 'Undo changes…' : `Undo ${formatCount(count)} changes…`;
}

/** Undoes the controlled changes after confirming, shelving them first when the user ticks the backup option. */
export async function undoChanges(workspacePath: string, changes: PendingChange[]): Promise<void> {
  const controlled = changes.filter(isControlled);
  if (controlled.length === 0) return;

  const answer = await askUndoChanges(controlled);
  if (!answer) return;

  const paths = controlled.map((change) => change.path);
  let backupShelveId: number | undefined;
  if (answer.backup) {
    // Backup before undo: if the shelve fails, nothing is undone.
    const backedUp = controlled.filter(isShelvable).map((change) => change.path);
    backupShelveId = await runOperation({
      title: `Backing up ${pluralize(controlled.length, 'change')}`,
      workspacePath,
      run: (operationId) => api.pendingChanges.shelve(workspacePath, backedUp, BACKUP_SHELVE_COMMENT, operationId),
      affects: isAffectedByShelving,
      onFailure: (error) => {
        toast.error("Couldn't shelve a backup, so nothing was undone", error);
        return true;
      },
    });
    if (backupShelveId === undefined) return;
  }

  const undone = await runVoidAction(workspacePlace(workspacePath), "Couldn't undo the changes", () => api.pendingChanges.undo(workspacePath, paths), isAffectedByPendingChangeEdit);
  if (!undone) return;

  const title = `Undid ${pluralize(controlled.length, 'change')}`;
  if (backupShelveId === undefined) {
    toast.success(title);
    return;
  }
  const shelveId = backupShelveId;
  toast.success(`${title} · backed up in shelve ${shelveId}`, undefined, {
    label: 'View',
    run: () => navigation.openPage({ kind: 'diff', title: `Shelve ${shelveId}`, target: { kind: 'shelve', shelveId } }),
  });
}

/** Opens the file with the app the OS associates with it; deleted items have nothing on disk to open. */
/** Opens a change's file as its menu's first entry does (`openFile`); a deleted file has nothing to open. */
export function openChange(workspacePath: string, change: PendingChange): void {
  if (existsOnDisk(change)) void openFile(absolutePath(workspacePath, change.path));
}

export async function deletePrivateFiles(workspacePath: string, changes: Pick<PendingChange, 'path'>[]): Promise<void> {
  const confirmed = await confirm({
    title: changes.length === 1 ? `Move ${fileNameOf(changes[0]!.path)} to the ${TRASH_NAME}?` : `Move ${formatCount(changes.length)} files to the ${TRASH_NAME}?`,
    message: `These files are not under version control. You can restore them from the ${TRASH_NAME}.`,
    confirmLabel: `Move to ${TRASH_NAME}`,
    danger: true,
  });
  if (!confirmed) return;

  await runAction(workspacePlace(workspacePath), "Couldn't delete the files", () =>
    api.system.moveToTrash(changes.map((change) => absolutePath(workspacePath, change.path))),
  );
}

/**
 * What deleting the selected changes acts on: the ones a checkin can delete, with their Unity `.meta` (`changes`), and
 * the rows the user selected among them (`rows`), which a joined `.meta` isn't.
 */
export function changesToDelete(selected: PendingChange[], metaOf: (change: PendingChange) => PendingChange | undefined = () => undefined) {
  const joinedMetas = new Set(selected.map(metaOf));
  const changes = withMetas(selected, metaOf).filter(canBeDeleted);
  return { changes, rows: changes.filter((change) => !joinedMetas.has(change)) };
}

/** The question before deleting, about the rows selected (a Unity `.meta` deleted along isn't one): what can't come back. */
export function deleteQuestion(rows: PendingChange[]): { title: string; message: string } {
  const one = rows.length === 1;
  return { title: one ? `Delete ${fileNameOf(rows[0]!.path)}?` : `Delete ${formatCount(rows.length)} items?`, message: deleteWarning(rows) };
}

function deleteWarning(rows: PendingChange[]): string {
  const folders = rows.some((row) => row.itemType === 'directory') ? 'A folder goes with everything in it. ' : '';
  return folders + whatCanComeBack(rows);
}

function whatCanComeBack(rows: PendingChange[]): string {
  const one = rows.length === 1;
  const neverCheckedIn = rows.filter((row) => !hasRevisions(row));
  if (neverCheckedIn.length === rows.length) return one ? "It was never checked in, so it can't be restored." : "They were never checked in, so they can't be restored.";

  // Undoing the delete brings back the revision the workspace loaded, not the edits made since.
  const edited = rows.some(hasContentChanges);
  const asCheckedIn = edited ? ', as last checked in' : '';
  if (neverCheckedIn.length === 0) {
    const lost = edited ? 'Your edits are lost. ' : '';
    return `${lost}Undo the changes to get ${one ? 'it' : 'them'} back${asCheckedIn}.`;
  }
  const gone =
    neverCheckedIn.length === 1
      ? `${fileNameOf(neverCheckedIn[0]!.path)} was never checked in, so it can't be restored.`
      : `${formatCount(neverCheckedIn.length)} items were never checked in, so they can't be restored.`;
  const lost = edited ? ' Edited files lose their edits.' : '';
  return `${gone}${lost} Undo the changes to get the rest back${asCheckedIn}.`;
}

/**
 * Deletes items (`cm remove`): off the disk, and a delete to check in. One never checked in has no revision to get it
 * back from. The question asks about `rows`, the ones the user selected.
 */
export async function deleteChanges(workspacePath: string, changes: PendingChange[], rows = changes): Promise<void> {
  const confirmed = await confirm({ ...deleteQuestion(rows), confirmLabel: 'Delete', danger: true });
  if (!confirmed) return;

  await runAction(workspacePlace(workspacePath), "Couldn't delete the items", () =>
    api.pendingChanges.remove(workspacePath, changes.map((change) => change.path)),
    isAffectedByPendingChangeEdit,
  );
}

export function addToSourceControl(workspacePath: string, changes: PendingChange[]): Promise<void | undefined> {
  return runAction(workspacePlace(workspacePath), "Couldn't add the files", () => api.pendingChanges.add(workspacePath, changes.map((change) => change.path)), isAffectedByPendingChangeEdit);
}

export function checkout(workspacePath: string, changes: PendingChange[]): Promise<void | undefined> {
  return runAction(workspacePlace(workspacePath), "Couldn't check out the files", () =>
    api.pendingChanges.checkout(workspacePath, changes.map((change) => change.path)),
    isAffectedByPendingChangeEdit,
  );
}

/** Search matches: asks which item is the other side of the change's move, and records the move. */
export async function searchMatches(workspacePath: string, change: PendingChange, side: MatchSide, listed: readonly PendingChange[]): Promise<void> {
  const match = await pickMoveMatch({ workspacePath, change, side, listed });
  if (!match) return;
  const recorded = await runVoidAction(
    workspacePlace(workspacePath),
    "Couldn't match the items",
    () => api.pendingChanges.recordMove(workspacePath, match.from, match.to),
    isAffectedByRecordedMove,
  );
  if (recorded) toast.success(matchedMessage(match));
}

/** Shows the suggested rules for the user to change, then adds what they confirm to `list`'s rules file. */
export async function askAndAddFilterRules(workspacePath: string, list: FilterRuleList, suggested: string[]): Promise<void> {
  const patterns = await askFilterRules(FILTER_LIST_FILES[list], suggested);
  if (patterns) await addFilterRules(workspacePath, list, patterns);
}

/** Adds rules to `list`'s rules file without asking: for a button whose label already names the one rule it adds. */
export async function addFilterRules(workspacePath: string, list: FilterRuleList, patterns: string[]): Promise<void> {
  const added = await runVoidAction(workspacePlace(workspacePath), "Couldn't update the rules", () => api.pendingChanges.addFilterRules(workspacePath, list, patterns));
  if (added) toast.success(`Added ${addedRulesWording(patterns)} to ${FILTER_LIST_FILES[list]}`);
}

/** “/Assets”, or “3 rules”. */
function addedRulesWording(patterns: string[]): string {
  return patterns.length === 1 ? `“${patterns[0]}”` : `${formatCount(patterns.length)} rules`;
}

export const FILTER_LIST_FILES: Record<FilterRuleList, string> = {
  ignore: 'ignore.conf',
  cloaked: 'cloaked.conf',
  hidden: 'hidden_changes.conf',
};
