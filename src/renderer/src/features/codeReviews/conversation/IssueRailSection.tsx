import { useId } from 'react';
import { IssueGlance } from '../../../components/issues/IssueDetailsSection';
import type { BranchIssue } from '../../../components/issues/useBranchIssue';
import styles from './ReviewConversation.module.css';

/**
 * The issue the reviewed branch is for, first beside the conversation, framed as the column's other sections are: what
 * the work is for, its status and who has it, at hand while it's reviewed (docs/features/issue-trackers.md, "A branch's
 * issue").
 */
export function IssueRailSection({ issue, shownAbove }: { issue: BranchIssue; shownAbove: string }) {
  // Its own per page: a review may show in two views kept mounted (`KeptView`).
  const titleId = useId();
  return (
    <section className={styles.railSection} aria-labelledby={titleId}>
      <h2 id={titleId} className={styles.railTitle}>
        Issue
      </h2>
      <IssueGlance issue={issue} shownAbove={shownAbove} />
    </section>
  );
}
