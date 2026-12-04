import type { BranchIncomingChanges, IncomingChanges, IncomingSummary, PartialIncomingChanges } from '@shared/domain/incoming';
import type { HostDiffs } from '../../components/diffExpansion';

/**
 * What the Incoming view shows under its header: the panes' skeleton while it reads, why it couldn't check, that the
 * workspace isn't on a branch (nothing comes in), that it has downloaded nothing yet (its first update brings the whole
 * branch, so nothing is listed: `NothingDownloaded`), that it is up to date (alone: there's no update to list), or the
 * incoming changesets and files. A partial workspace loads no one changeset: it shows the loaded items the branch head
 * would change instead.
 */
export type IncomingViewState =
  | { kind: 'reading' }
  | { kind: 'failed' }
  | { kind: 'notOnBranch' }
  | { kind: 'downloading' }
  | { kind: 'nothingDownloaded'; branch: string }
  | { kind: 'upToDate' }
  | { kind: 'incoming'; incoming: BranchIncomingChanges }
  | { kind: 'partial'; incoming: PartialIncomingChanges };

/**
 * `incoming`: what the query holds; `pending`: it has never answered; `failed`: its last read failed. A read that
 * fails after one that answered (a refresh, a focus) keeps what that one read (`incomingRefreshFailed` says so in the
 * header): only with nothing read does the error take the body. `check`: what the incoming check saw, which tells a
 * workspace that has downloaded nothing, for which the incoming changes are never read (`incomingChangesFor`), and
 * whether that workspace's first update runs, downloading the whole branch (`useIncomingCheckWaits`).
 */
export function incomingViewState(
  incoming: IncomingChanges | undefined,
  pending: boolean,
  failed: boolean,
  check: { summary: IncomingSummary | undefined; downloading: boolean },
): IncomingViewState {
  if (check.downloading) return { kind: 'downloading' };
  if (check.summary && 'nothingDownloaded' in check.summary) return { kind: 'nothingDownloaded', branch: check.summary.branch };
  if (!incoming) return pending || !failed ? { kind: 'reading' } : { kind: 'failed' };
  if (readBeforeWorkspaceMoved(incoming, check.summary)) return { kind: 'reading' };
  if (!incoming.branch) return { kind: 'notOnBranch' };
  if ('nothingDownloaded' in incoming) return { kind: 'nothingDownloaded', branch: incoming.branch };
  if ('partial' in incoming) return incoming.items.length === 0 ? { kind: 'upToDate' } : { kind: 'partial', incoming };
  return incoming.changesetCount === 0 ? { kind: 'upToDate' } : { kind: 'incoming', incoming };
}

/**
 * The incoming changes shown are a read from before the workspace moved (an update, a switch): `useIncomingChanges`
 * keeps the last read on screen while the next one runs, and that one still lists what the update brought. A head
 * that moved keeps it: the workspace is where it was, and the list only grows.
 */
function readBeforeWorkspaceMoved(incoming: IncomingChanges, summary: IncomingSummary | undefined): boolean {
  if (!incoming.branch || 'partial' in incoming || 'nothingDownloaded' in incoming) return false;
  if (!summary?.branch || 'partial' in summary || 'nothingDownloaded' in summary) return false;
  return incoming.branch !== summary.branch || incoming.loadedChangeset !== summary.loadedChangeset;
}

/** The diffs Incoming can show, for an expanded diff to end once there are none (`collapsesWithHost`): up to date, say. */
export function incomingDiffs(kind: IncomingViewState['kind']): HostDiffs {
  if (kind === 'reading') return 'reading';
  return kind === 'incoming' || kind === 'partial' ? 'some' : 'none';
}

/**
 * Whether the header says the last check failed: it did, and the view keeps what an earlier one read
 * (`incomingViewState`), which may be out of date. With nothing read, the failure takes the view instead.
 */
export function incomingRefreshFailed(incoming: IncomingChanges | undefined, failed: boolean): boolean {
  return failed && incoming !== undefined;
}

/** What Incoming's header says under its title: the words about the branch (tipped with its name), and whether the last check failed. */
export interface IncomingHeaderSubtitle {
  branchWords: { words: string; branch: string } | undefined;
  refreshFailed: boolean;
}

/**
 * `words`: what the view says about the branch (`incomingSubtitle`, or its name before the list is read). Undefined
 * when there is nothing to say, so the header holds no empty line.
 */
export function incomingHeaderSubtitle(incoming: IncomingChanges | undefined, words: string | undefined, failed: boolean): IncomingHeaderSubtitle | undefined {
  const branchWords = incoming?.branch && words ? { words, branch: incoming.branch } : undefined;
  const refreshFailed = incomingRefreshFailed(incoming, failed);
  return branchWords || refreshFailed ? { branchWords, refreshFailed } : undefined;
}
