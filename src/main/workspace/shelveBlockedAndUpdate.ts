import type { ShelvedForUpdate, UpdateResolutions } from '@shared/domain/incoming';
import { onLinksThemselves } from '../cm/symlinkArgs';
import { updateCommand } from '../cm/updateArgs';
import { toAbsolutePaths } from '../files/workspacePaths';
import { readChangesetIncomingChanges } from '../merge/incoming';
import { unresolvedConflicts, updateMergingConflicts } from '../merge/updateWithMerge';
import type { OperationContext } from '../operations/OperationTracker';
import { shelvedContents } from './pendingSnapshot';
import { changesPutBackError, failureReason } from './putShelvedChangesBack';
import { readPendingSnapshot } from './readPendingChanges';
import { runUpdating } from './runUpdating';
import { selectorObjectRef } from './selectorObjectRef';
import type { ShelveFlowDependencies } from './shelveFlowDependencies';
import { newShelveRecord, NO_TARGET } from './shelveRecord';
import { describeSelector } from './switchSelectors';
import { createAutomaticShelve } from './verifiedShelve';
import { readWorkspaceIdentity } from './workspaceIdentity';

/**
 * Updates past incoming changesets that deleted or moved files changed locally, which `cm update` can't merge:
 * 1. Shelve just those files with the automatic-shelve comment, check the shelve holds them, and record it like
 *    changes left on a switch, so Changes offers them back (restoring merges the shelve without any external tool).
 * 2. Undo them and update, writing the user's merge of the files changed on both sides (`resolutions`), unless some of
 *    those have none yet: Incoming then shows only them.
 * If the update fails, the files are put back.
 */
export async function shelveBlockedAndUpdate(
  deps: ShelveFlowDependencies,
  workspacePath: string,
  resolutions: UpdateResolutions | null,
  context: OperationContext,
): Promise<ShelvedForUpdate> {
  const { cm, records } = deps;
  const incoming = await readChangesetIncomingChanges(cm, workspacePath);
  if (incoming.blockedPaths.length === 0) throw new Error('Nothing blocks the update anymore: update from Incoming.');

  const workspace = await readWorkspaceIdentity(cm, workspacePath);
  const kind = await deps.kindOf(workspacePath);
  const objectRef = await selectorObjectRef(cm, workspacePath, workspace.selector);
  if (!objectRef) throw new Error(`Couldn't find ${describeSelector(workspace.selector)} in the repository, so nothing was shelved.`);

  const snapshot = await readPendingSnapshot(cm, workspacePath);
  const blocked = new Set(incoming.blockedPaths);
  const changes = snapshot.changes.filter((change) => blocked.has(change.path));

  context.beginStep('Shelving the blocking files', 1, 2);
  const shelve = await createAutomaticShelve(cm, workspacePath, changes, objectRef, kind, context, incoming.blockedPaths);
  const record = newShelveRecord(workspace, shelve.id, shelvedContents(snapshot, changes), { mode: 'leave', reason: 'update', objectRef, target: NO_TARGET });
  records.save(record);
  const result = { shelveId: shelve.id, count: record.paths.length };

  // From here on the changes live in the shelve: a failure puts them back.
  try {
    await cm.query(onLinksThemselves('undo', ...toAbsolutePaths(workspacePath, incoming.blockedPaths)), { cwd: workspacePath });
    if (unresolvedConflicts(incoming.conflicts, resolutions).length > 0) return { ...result, updated: false, backupDirectory: null, notUpdated: [] };

    context.beginStep('Updating', 2, 2);
    if (incoming.conflicts.length > 0) {
      // The blocking files are undone: what came in, read before shelving, is all the update has to merge.
      return { ...result, updated: true, ...(await updateMergingConflicts(cm, workspacePath, [updateCommand(kind)], incoming.conflicts, resolutions ?? {}, deps.backupsRoot, context)) };
    }
    const notUpdated = await runUpdating(cm, workspacePath, updateCommand(kind), { progressOf: context.progressOf });
    return { ...result, updated: true, backupDirectory: null, notUpdated };
  } catch (error) {
    throw await changesPutBackError(deps, workspacePath, record, `Couldn't update: ${failureReason(error)}`, context);
  }
}
