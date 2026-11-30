import { IssueChip } from './IssueChip';
import type { BranchIssue } from './useBranchIssue';

/**
 * A branch's issue as a chip: its key, its status's color once read; its card the title, status and assignee (the
 * branch's comment already says what it's about); a click opens it in the browser.
 */
export function BranchIssueChip({ issue }: { issue: BranchIssue }) {
  return <IssueChip reference={{ key: issue.key, bare: false }} source={issue.key} tracker={issue.tracker} compact={false} interactive keyOnly />;
}

