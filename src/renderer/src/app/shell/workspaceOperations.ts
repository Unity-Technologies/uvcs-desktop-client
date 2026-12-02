import type { IncomingChanges } from '@shared/domain/incoming';
import { selectorSpec } from '@shared/domain/specs';
import type { SwitchChangesAction } from '@shared/domain/switchWithChanges';
import type { WorkspaceSelector } from '@shared/domain/workspace';
import { api } from '../../api/client';
import { askSwitchWithChanges } from '../../features/branches/SwitchWithChangesDialog';
import { planSwitch } from '../../features/branches/switchOptions';
import { knownIncomingSummary } from '../../features/incoming/incomingChipState';
import { incomingCount } from '../../features/incoming/incomingCount';
import { explainUpdateConflicts, offerFilesNotUpdated, showUpdatedMoment, updateToBranchHead } from '../../features/incoming/updateOperations';
import { incomingChangesFor, incomingChangesKey } from '../../features/incoming/incomingChangesRead';
import { lastIncomingSummary, recheckIncoming } from '../../features/incoming/useIncomingSummary';
import { askWholeBranchDownload } from '../../features/partialWorkspace/WholeBranchDialog';
import { wholeBranchCancellable } from '../../features/partialWorkspace/wholeBranchDownload';
import { branchLabel } from '../../lib/branchLabels';
import { toast } from '../../ui/toast/toastStore';
import { refuseWhileBusy, runOperation, runRead } from '../operations/runOperation';
import { queryClient } from '../queryClient';
import { isAffectedByCheckinOrUpdate } from '../refresh/refreshScopes';
import { switchToast, wholeBranchToast } from './switchToast';

/** Resolves to whether it updated. */
export async function updateWorkspace(workspacePath: string): Promise<boolean> {
  const updated = await runOperation({
    title: 'Updating workspace',
    workspacePath,
    kind: 'update',
    affects: isAffectedByCheckinOrUpdate,
    run: (operationId) => api.workspaces.update(workspacePath, operationId),
    success: ({ notUpdated }) => (notUpdated.length > 0 ? null : { title: 'Workspace is up to date' }),
    onFailure: explainUpdateConflicts,
  });
  if (!updated) return false;
  await offerFilesNotUpdated(workspacePath, updated.notUpdated);
  return true;
}

/** Updates the workspace, after asking the server whether there is anything new; says so when there isn't. */
export async function updateUnlessUpToDate(workspacePath: string): Promise<void> {
  // While the check waits for the workspace info, what it last saw still tells a workspace with nothing downloaded.
  const checked = (await recheckIncoming(workspacePath).catch(() => undefined)) ?? lastIncomingSummary(workspacePath);
  // Nothing downloaded yet: the update brings the whole branch, never "already up to date".
  if (checked && 'nothingDownloaded' in checked) return void (await updateToBranchHead(workspacePath, checked));
  // The success moment counts as the chip did: further than the check once the incoming changes were read.
  const readFor = incomingChangesFor(checked, false);
  const read = readFor && queryClient.getQueryData<IncomingChanges>(incomingChangesKey(workspacePath, readFor));
  const summary = knownIncomingSummary(checked, read);
  if (summary?.branch && incomingCount(summary)?.count === 0) toast.info('Already up to date', `Your workspace has everything on ${branchLabel(summary.branch)}.`);
  else if ((await updateWorkspace(workspacePath)) && summary) showUpdatedMoment(workspacePath, summary);
}

/**
 * Switches the workspace to a branch, changeset, label or shelve spec: every switch in the app goes through here.
 * With pending changes it asks (or follows the setting) whether to leave them behind, bring them along or undo them;
 * `pendingChanges` skips the question when the caller already asked. Resolves to whether the workspace switched.
 */
export async function switchWorkspace(
  workspacePath: string,
  targetSpec: string,
  displayName: string,
  pendingChanges?: SwitchChangesAction,
): Promise<boolean> {
  if (refuseWhileBusy(workspacePath)) return false;
  const action = pendingChanges ?? (await choosePendingChangesAction(workspacePath, targetSpec, displayName));
  if (action === null) return false;

  const result = await runOperation({
    title: `Switching to ${displayName}`,
    workspacePath,
    kind: 'switch',
    run: (operationId) => api.workspaces.switchTo(workspacePath, targetSpec, operationId, action),
    // Once changes are shelved, stopping halfway would leave them in limbo.
    cancellable: !action,
    success: (switched) => switchToast(switched, displayName),
  });
  await offerFilesNotUpdated(workspacePath, result?.notUpdated);
  return Boolean(result);
}

/** Makes a partial workspace standard, after asking: it downloads everything its branch holds. Resolves to whether it did. */
export async function downloadWholeBranch(workspacePath: string, selector: WorkspaceSelector): Promise<boolean> {
  if (refuseWhileBusy(workspacePath)) return false;
  const preflight = await runRead("Couldn't download the whole branch", () => api.workspaces.switchPreflight(workspacePath, selectorSpec(selector)));
  if (!preflight) return false;
  const confirmation = await askWholeBranchDownload(preflight);
  if (!confirmation) return false;

  const result = await runOperation({
    title: 'Downloading the whole branch',
    workspacePath,
    kind: 'switch',
    run: (operationId) => api.workspaces.downloadWholeBranch(workspacePath, operationId, confirmation.pendingChanges),
    cancellable: wholeBranchCancellable(confirmation),
    success: (downloaded) => wholeBranchToast(downloaded, selector.name),
  });
  await offerFilesNotUpdated(workspacePath, result?.notUpdated);
  return Boolean(result);
}

/** Undefined: nothing to decide. Null: the user cancelled, or the switch isn't possible. */
async function choosePendingChangesAction(workspacePath: string, targetSpec: string, displayName: string): Promise<SwitchChangesAction | undefined | null> {
  const preflight = await runRead(`Couldn't switch to ${displayName}`, () => api.workspaces.switchPreflight(workspacePath, targetSpec));
  if (!preflight) return null;

  const { pendingChangesOnSwitch } = await api.settings.get();
  const plan = planSwitch(preflight, pendingChangesOnSwitch, 'switch');
  switch (plan.kind) {
    case 'plain':
      return undefined;
    case 'automatic':
      return plan.action;
    case 'ask':
    case 'blockedByMerge':
      return (
        (await askSwitchWithChanges({ targetName: displayName, preflight, choice: plan.choice, inMerge: plan.kind === 'blockedByMerge' })) ?? null
      );
  }
}
