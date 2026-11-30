import { IssueChip } from './IssueChip';
import type { PlaceTracker } from './placeTracker';
import { useIssueReads } from './useIssueReads';
import { usePlaceTracker } from './useIssueTrackers';

/** The issue a branch is for, and the place's tracker that reads it. */
export interface BranchIssue {
  key: string;
  tracker: PlaceTracker;
}

/**
 * The issue a branch's name says it is for (`IssueReferenceReader.issueOfBranch`), read once the selection settles so
 * its chip shows its status; none without a tracker, or for a name that names no issue.
 */
export function useBranchIssue(branch: string | undefined): BranchIssue | null {
  const tracker = usePlaceTracker();
  const key = (branch !== undefined && tracker?.reader.issueOfBranch(branch)) || null;
  useIssueReads(key ? [key] : []);
  return tracker && key ? { key, tracker } : null;
}

/**
 * A branch's issue in its details' meta row: its key, its status's color once read; its card the title, status and
 * assignee (the branch's comment above already says what it's about); a click opens it in the browser.
 */
export function BranchIssueChip({ issue }: { issue: BranchIssue }) {
  return <IssueChip reference={{ key: issue.key, bare: false }} source={issue.key} tracker={issue.tracker} compact={false} interactive keyOnly />;
}
