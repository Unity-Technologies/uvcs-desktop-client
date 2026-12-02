import { workspacePlace } from '@shared/domain/place';
import type { PendingChange } from '@shared/domain/pendingChanges';
import { ApiError, api } from '../../api/client';
import { navigation } from '../../app/navigation/navigationStore';
import { runAction, runOperation, runRead } from '../../app/operations/runOperation';
import { queryClient } from '../../app/queryClient';
import { rememberRecentComment } from '../../app/settings/useSettings';
import { workspaceInfoQuery } from '../../app/workspace/useWorkspace';
import { isAffectedByCheckinOrUpdate, isAffectedByPendingChangeEdit, isAffectedByShelving, withChangeRequestsApplied } from '../../app/refresh/refreshScopes';
import { commentLineText } from '../../lib/comments/commentText';
import { pluralize } from '../../lib/text';
import { prompt } from '../../ui/dialog/prompt';
import { updateToBranchHead, updateToIncoming } from '../incoming/updateOperations';
import { branchLabel } from '../../lib/branchLabels';
import { confirm } from '../../ui/dialog/confirm';
import type { NothingDownloaded } from '@shared/domain/incoming';
import { shelveAway } from '../shelves/shelveOperations';
import { useCheckinAfterUpdateStore } from './checkinAfterUpdate';
import { expectedCheckinResult, releasedCheckoutsNote } from './checkinOutcome';
import { checkinRejection, overlappingPaths, type CheckinRejection } from './checkinRejection';
import { askCatchUpForCheckin } from './CheckinRejectedDialog';
import { checkedInMessage, useSuccessMomentStore } from './successMoment';
import { changeRequestsNotAppliedText } from '../codeReviews/changeRequests/notApplied';
import { useCommandLogStore } from '../../app/shell/commandLogStore';

interface CheckinOptions {
  workspacePath: string;
  /** Every change that goes in: what the user checked, and what a folder takes along once they agreed. */
  changes: PendingChange[];
  /** What to give cm for them (`checkinPathsOf`). */
  paths: string[];
  addsPrivate: boolean;
  /** Private items added before checking in (`checkinPathsOf`). */
  addsFirst?: string[];
  comment: string;
  /** The incoming check saw the branch move on: update (or review what came in) before checking in, not after a rejection. */
  updateFirst?: boolean;
  /** Every pending change goes in: the success moment in the empty Changes tells it, so no toast does. */
  quiet?: boolean;
  /**
   * The comment goes in the recent comments (true unless said): not one the app wrote for a single use, such as a
   * review suggestion's "Apply suggestion from …", which names a change request no longer pending once applied.
   */
  remembersComment?: boolean;
  /** The user's whole check-in, offered again once a sign-in it was refused for is made (`OperationOptions.again`). */
  again?: () => unknown;
}

/**
 * Checks in the given changes. Resolves to true when a changeset was created. When someone checked in to the branch
 * meanwhile, offers to update and check in again (or to review what came in first); known beforehand (`updateFirst`),
 * it does so up front.
 */
export async function checkinChanges(options: CheckinOptions): Promise<boolean> {
  const { workspacePath, changes, paths, addsPrivate, addsFirst, comment } = options;
  if (options.updateFirst) return catchUpAndCheckin({ ...options, updateFirst: false }, null);

  const rejected: { rejection?: CheckinRejection } = {};
  const result = await runOperation({
    title: checkinTitle(changes.length),
    workspacePath,
    run: async (operationId) =>
      expectedCheckinResult(await api.pendingChanges.checkin(workspacePath, { paths, comment, addsPrivate, addsFirst }, operationId), changes),
    affects: withChangeRequestsApplied(isAffectedByCheckinOrUpdate, comment),
    success: (done) => {
      if (done.kind === 'noChanges') return releasedCheckoutsNote(changes.length);
      // Checked in, but the change requests the comment names weren't applied: said even when the moment would be quiet.
      // No failure to point at in the status bar: `cm` failed after checking in (`markHandled`).
      if (done.changeRequestsNotApplied) useCommandLogStore.getState().markHandled(done.changeRequestsNotApplied.logEntryId);
      const notApplied = changeRequestsNotAppliedText(done.changeRequestsNotApplied?.requests ?? []);
      if (options.quiet && !notApplied) return null;
      return {
        ...(notApplied && { kind: 'info' as const, detail: notApplied }),
        title: checkedInMessage(done.changesetId, done.branch),
        action: {
          label: 'View',
          run: () => navigation.openPage({ kind: 'diff', title: `Changeset ${done.changesetId}`, target: { kind: 'changeset', changesetId: done.changesetId } }),
        },
      };
    },
    again: options.again,
    onFailure: (error) => {
      rejected.rejection = (error instanceof ApiError && checkinRejection(error.command)) || undefined;
      return rejected.rejection !== undefined;
    },
  });
  if (!result) return rejected.rejection ? catchUpAndCheckin(options, rejected.rejection) : false;
  // Only checkouts without edits went in: released, and no changeset to celebrate. The comment stays for a real one.
  if (result.kind === 'noChanges') return false;

  useCheckinAfterUpdateStore.getState().forget(workspacePath);
  useSuccessMomentStore.getState().show(workspacePath, { verb: 'Checked in', changesetId: result.changesetId, detail: commentLineText(comment) || undefined });
  if (comment.trim() && options.remembersComment !== false) await rememberComment(workspacePath, comment.trim());
  return true;
}

/**
 * The branch moved on since the workspace was updated: `rejection` tells where it stood when `cm` refused the checkin,
 * null when the incoming check told beforehand. When what came in touches none of the files being checked in and
 * updating needs no decision, updates and checks in the same files with the same comment (asking first only after a
 * rejection). Otherwise leads to Incoming; once the workspace is updated, Changes offers to check in.
 */
async function catchUpAndCheckin(options: CheckinOptions, rejection: CheckinRejection | null): Promise<boolean> {
  const { workspacePath, changes } = options;
  // Each step refused for a sign-in offers the whole check-in again, as the user started it.
  const again = options.again && { what: checkinTitle(changes.length), run: options.again };
  const incoming = await runRead("Couldn't check what came in", () => api.merge.incomingChanges(workspacePath), { place: workspacePlace(workspacePath), again });
  // A partial workspace checks in without catching up (`behindBranch`), and `cm` never asks it to merge first.
  if (!incoming?.branch || 'partial' in incoming) return false;
  if ('nothingDownloaded' in incoming) return downloadAndCheckin(options, incoming, rejection);
  // Someone updated the workspace since the incoming check: nothing to catch up with.
  if (!rejection && incoming.changesets.length === 0) return checkinChanges(options);

  const overlapping = overlappingPaths(incoming.files, changes.map((change) => change.path));
  const needsReview = overlapping.length + incoming.conflicts.length + incoming.blockedPaths.length > 0;
  const choice = !rejection && !needsReview ? 'updateAndCheckin' : await askCatchUpForCheckin({ incoming, overlapping, needsReview, rejected: rejection !== null });
  if (!choice) return false;

  if (choice === 'review') {
    // Changes offers to check in once the workspace updated past where it was. The automatic path checks in by itself,
    // so it remembers nothing: the offer would show while that checkin runs.
    const loadedChangeset = rejection?.loadedChangeset ?? incoming.loadedChangeset;
    useCheckinAfterUpdateStore.getState().remember(workspacePath, { branch: incoming.branch, loadedChangeset });
    navigation.goToView('incoming');
    return false;
  }
  if (!(await updateToIncoming(workspacePath, incoming, options.again))) return false;
  return checkinChanges(options);
}

/**
 * A workspace that has downloaded nothing has the whole branch to bring before it checks in: no changesets or files to
 * review, since what came in is everything. Known beforehand ("Update & check in"), it updates and checks in; refused
 * by `cm` instead, it asks first, as the user didn't ask for an update, and the answer reaches the caller.
 */
async function downloadAndCheckin(options: CheckinOptions, nothing: NothingDownloaded, rejection: CheckinRejection | null): Promise<boolean> {
  if (rejection && !(await confirmDownloadFirst(nothing))) return false;
  return (await updateToBranchHead(options.workspacePath, nothing, options.again)) && checkinChanges(options);
}

function confirmDownloadFirst({ branch }: NothingDownloaded): Promise<boolean> {
  return confirm({
    title: 'Update before checking in',
    message: `Nothing has been downloaded from ${branchLabel(branch)} yet. Update to download it, then check in your changes.`,
    confirmLabel: 'Update & check in',
  });
}

function checkinTitle(count: number): string {
  return `Checking in ${pluralize(count, 'change')}`;
}

/**
 * Shelves the given changes and undoes them, or with `keep` leaves them in the workspace. Resolves to true when a
 * shelve was created.
 */
interface ShelveOptions {
  workspacePath: string;
  /** Every change shelved: what the user checked, and what a folder takes along once they agreed. */
  changes: PendingChange[];
  /** What to give cm for them (`checkinPathsOf`): cm takes everything under each path. */
  paths: string[];
  comment: string;
  /** The changes stay in the workspace; otherwise they are undone once shelved. */
  keep: boolean;
}

export async function shelveChanges({ workspacePath, changes, paths, comment, keep }: ShelveOptions): Promise<boolean> {
  const shelveComment = comment.trim() || (await prompt({ title: 'Shelve changes', label: 'Comment', confirmLabel: 'Shelve' }));
  if (!shelveComment) return false;
  if (!keep) return (await shelveAway(workspacePath, { paths: changes.map((change) => change.path), targets: paths }, shelveComment)) !== undefined;

  const shelveId = await runOperation({
    title: `Shelving ${pluralize(changes.length, 'change')}`,
    workspacePath,
    run: (operationId) => api.pendingChanges.shelve(workspacePath, paths, shelveComment, operationId),
    affects: isAffectedByShelving,
    success: (id) => ({ title: `Shelved as shelve ${id}`, detail: 'Your changes are still in the workspace.' }),
  });
  return shelveId !== undefined;
}

export function undoUnchangedCheckouts(workspacePath: string): Promise<void | undefined> {
  return runAction(workspacePlace(workspacePath), "Couldn't undo the unchanged checkouts", () => api.pendingChanges.undoUnchanged(workspacePath), isAffectedByPendingChangeEdit);
}

/**
 * Puts the comment first among the recent ones the check-in panel offers in the workspace's repository, once
 * (`rememberRecentComment`, which the main process applies). The repository comes from the workspace's info, which
 * Changes has already read (`cm wi`, a local read); a workspace whose info can't be read remembers nothing.
 */
async function rememberComment(workspacePath: string, comment: string): Promise<void> {
  const { repository } = await queryClient.ensureQueryData(workspaceInfoQuery(workspacePath)).catch(() => ({ repository: undefined }));
  if (repository) await rememberRecentComment(repository, comment);
}
