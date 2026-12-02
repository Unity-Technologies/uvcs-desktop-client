import { hasDownloadedNothing, type LoadedBranch } from '@shared/domain/incoming';
import { branchLabel } from '../../lib/branchLabels';

/**
 * What Incoming and Changes say of a workspace that has downloaded nothing yet (`NothingDownloaded`), over the one
 * thing that fixes it: Update.
 */
export const NOTHING_DOWNLOADED_TITLE = 'Your workspace has no files yet';

export function nothingDownloadedDetail(branch: string): string {
  return `Update to download the latest from ${branchLabel(branch)}.`;
}

/**
 * Whether the incoming check waits, asking nothing: while an update or a switch rewrites a workspace that has
 * downloaded nothing (`hasDownloadedNothing`), such as a new workspace's first update, which brings the whole branch.
 * Once it ends, the workspace info names the changeset it loaded, and the check runs from there.
 */
export function incomingCheckWaits(loaded: LoadedBranch | undefined, rewritingFiles: boolean): boolean {
  return rewritingFiles && Boolean(loaded && 'loadedChangeset' in loaded && hasDownloadedNothing(loaded));
}
