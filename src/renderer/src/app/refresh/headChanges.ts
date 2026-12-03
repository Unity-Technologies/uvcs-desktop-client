import { EMPTY_CHANGESET, type BranchIncoming, type IncomingSummary, type NothingDownloaded } from '@shared/domain/incoming';
import type { WorkspaceInfo } from '@shared/domain/workspace';

type LoadedState = Pick<WorkspaceInfo, 'selector' | 'loadedChangeset'>;

/** The workspace now loads another changeset, branch, label or shelve (a checkin, update or switch). */
export function loadedChangesetChanged(before: LoadedState, after: LoadedState): boolean {
  return before.loadedChangeset !== after.loadedChangeset || selectorChanged(before, after);
}

/** The workspace is on another branch, label, changeset or shelve. */
function selectorChanged(before: LoadedState, after: LoadedState): boolean {
  return before.selector.kind !== after.selector.kind || before.selector.name !== after.selector.name;
}

/** The part of the workspace info that a query's key holds (`keyedByWorkspaceInfo`). */
export type WorkspaceInfoPart = 'selector' | 'loadedChangeset';

/** Whether a query keyed by `part` of the workspace info has another key now. */
export function workspaceInfoKeyMoved(part: WorkspaceInfoPart, before: LoadedState, after: LoadedState): boolean {
  return part === 'loadedChangeset' ? loadedChangesetChanged(before, after) : selectorChanged(before, after);
}

/**
 * Someone else checked in to the loaded branch: its head moved while the workspace stayed where it was.
 * Our own checkins and updates move the loaded changeset too, and refresh everything by themselves. A partial workspace
 * loads no one changeset, so its own checkin moves only the head: what tells someone else's is that the head now brings
 * items.
 */
export function branchHeadMovedOnServer(before: IncomingSummary, after: IncomingSummary): boolean {
  if (!before.branch || !after.branch || before.branch !== after.branch || before.headChangeset === after.headChangeset) return false;
  if ('partial' in before || 'partial' in after) return 'partial' in before && 'partial' in after && after.itemCount > 0;
  return loadedChangesetOf(before) === loadedChangesetOf(after);
}

/** Where the check saw the workspace stand: a workspace that downloaded nothing stands at the empty changeset. */
function loadedChangesetOf(summary: BranchIncoming | NothingDownloaded): number {
  return 'nothingDownloaded' in summary ? EMPTY_CHANGESET : summary.loadedChangeset;
}
