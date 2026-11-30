import { IssueChip } from './IssueChip';
import { issueStatusWords } from './issueChipShape';
import type { BranchIssue } from './useBranchIssue';
import styles from './BranchIssueChip.module.css';

/**
 * A branch's issue as a chip: its key, its status's color once read; its card the title, status and assignee (the
 * branch's comment already says what it's about); a click opens it in the browser.
 */
export function BranchIssueChip({ issue }: { issue: BranchIssue }) {
  return <IssueChip reference={{ key: issue.key, bare: false }} source={issue.key} tracker={issue.tracker} compact={false} interactive keyOnly />;
}

/** A branch's issue on a line of its own in a details panel: its chip, then its status in the tracker's words once read. */
export function BranchIssueLine({ issue }: { issue: BranchIssue }) {
  const status = issueStatusWords(issue.read);
  return (
    <div className={styles.line}>
      <BranchIssueChip issue={issue} />
      {status && <span className={styles.status}>{status}</span>}
    </div>
  );
}
