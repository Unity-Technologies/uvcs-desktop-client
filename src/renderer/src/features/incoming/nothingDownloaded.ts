import { hasDownloadedNothing, type IncomingSummary, type LoadedBranch } from '@shared/domain/incoming';
import { branchLabel } from '../../lib/branchLabels';

/**
 * What Incoming and Changes say of a workspace that has downloaded nothing yet (`NothingDownloaded`), over the one
 * thing that fixes it: Update. True of one that holds files of its own too, which were never downloaded.
 */
export function nothingDownloadedTitle(branch: string): string {
  return `Nothing downloaded from ${branchLabel(branch)} yet`;
}

export const NOTHING_DOWNLOADED_DETAIL = 'Update to download its latest files.';

/**
 * Whether the incoming check waits, asking nothing: while an update or a switch rewrites a workspace that has
 * downloaded nothing (`hasDownloadedNothing`), such as a new workspace's first update, which brings the whole branch,
 * and while its workspace info predates that rewrite (`infoPredatesRewrite`): until the info is read again, it still
 * says changeset 0. The check then runs from the changeset the update loaded. Any other read of the info (a focus, a
 * change to `.plastic`) leaves the check as it was.
 */
export function incomingCheckWaits(loaded: LoadedBranch | undefined, { rewritingFiles, infoPredatesRewrite }: { rewritingFiles: boolean; infoPredatesRewrite: boolean }): boolean {
  return (rewritingFiles || infoPredatesRewrite) && Boolean(loaded && 'loadedChangeset' in loaded && hasDownloadedNothing(loaded));
}

/**
 * Whether the workspace info was read before the last update or switch on the workspace ended (`rewritesEndedAt`),
 * so it may still say where the workspace stood before it. False with no rewrite ended, or no info read.
 */
export function infoPredatesRewrite(infoUpdatedAt: number | undefined, rewriteEndedAt: number | undefined): boolean {
  return infoUpdatedAt !== undefined && rewriteEndedAt !== undefined && infoUpdatedAt < rewriteEndedAt;
}

/**
 * The check's summary as every screen takes it: while the check waits (`incomingCheckWaits`), what an earlier check
 * saw of a workspace with nothing downloaded is dropped, since a first update may just have brought the whole branch.
 * Screens then show the check as unanswered, never "Update" for a moment after the update ended.
 */
export function summaryWhileChecking(summary: IncomingSummary | undefined, checkWaits: boolean): IncomingSummary | undefined {
  return checkWaits && summary && 'nothingDownloaded' in summary ? undefined : summary;
}
