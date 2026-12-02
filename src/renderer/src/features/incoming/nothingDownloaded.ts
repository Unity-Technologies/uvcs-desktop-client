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
 * and while its workspace info is read again (`readingInfo`), as it is right after the update ends: until that read
 * names the changeset the update loaded, the info still says changeset 0. The check then runs from that changeset.
 */
export function incomingCheckWaits(loaded: LoadedBranch | undefined, { rewritingFiles, readingInfo }: { rewritingFiles: boolean; readingInfo: boolean }): boolean {
  return (rewritingFiles || readingInfo) && Boolean(loaded && 'loadedChangeset' in loaded && hasDownloadedNothing(loaded));
}

/**
 * The check's summary as every screen takes it: while the check waits (`incomingCheckWaits`), what an earlier check
 * saw of a workspace with nothing downloaded is dropped, since a first update may just have brought the whole branch.
 * Screens then show the check as unanswered, never "Update" for a moment after the update ended.
 */
export function summaryWhileChecking(summary: IncomingSummary | undefined, checkWaits: boolean): IncomingSummary | undefined {
  return checkWaits && summary && 'nothingDownloaded' in summary ? undefined : summary;
}
