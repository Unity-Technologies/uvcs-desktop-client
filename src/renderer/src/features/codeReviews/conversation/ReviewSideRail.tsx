import { useId } from 'react';
import { FileDiff } from 'lucide-react';
import type { CodeReview } from '@shared/domain/codeReview';
import { navigation } from '../../../app/navigation/navigationStore';
import { reviewDetailsSections } from '../reviewDetailsSections';
import { useBranchIssue } from '../../../components/issues/useBranchIssue';
import { reviewedBranchOf } from '../mergeRequestState';
import { BranchAttributesSection } from './BranchAttributesSection';
import { IssueRailSection } from './IssueRailSection';
import { NotificationsSection } from './NotificationsSection';
import { ReviewersSection } from './ReviewersSection';
import type { OpenItem } from './threadPick';
import { ThreadKindIcon } from './ThreadKindIcon';
import { threadKindName } from './threadBadges';
import styles from './ReviewConversation.module.css';

interface ReviewSideRailProps {
  review: CodeReview;
  /** The change requests and questions still open, the one gone to last current (`openItemsOf`). */
  open: readonly OpenItem[];
  /** Goes to a thread in the conversation: scrolled to, lit and ringed (`pickThread`). */
  onPick: (threadId: number) => void;
}

/**
 * Beside the conversation: the issue its branch is for, who reviews it and the status each gave, the change requests and questions still open,
 * whether the user gets its emails, and the reviewed branch's attributes (`reviewDetailsSections`).
 */
export function ReviewSideRail({ review, open, onPick }: ReviewSideRailProps) {
  // Its own per page: a review may show in two views kept mounted (`KeptView`).
  const titleId = useId();
  const { branchAttributes } = reviewDetailsSections(review);
  const issue = useBranchIssue(reviewedBranchOf(review));
  return (
    <aside className={styles.rail}>
      {issue && <IssueRailSection issue={issue} shownAbove={review.title} />}
      <ReviewersSection review={review} />
      <section className={styles.railSection} aria-labelledby={titleId}>
        <h2 id={titleId} className={styles.railTitle}>
          Open <span className={styles.railCount}>{open.length}</span>
        </h2>
        {open.length === 0 && <p className={styles.railEmpty}>Nothing left to answer</p>}
        <ul className={styles.openItems}>
          {open.map((item) => (
            <li key={item.threadId} className={styles.openItem} data-current={item.current || undefined}>
              <button type="button" className={styles.openItemPick} aria-current={item.current || undefined} onClick={() => onPick(item.threadId)}>
                <ThreadKindIcon kind={threadKindName(item.thread.root)} />
                <span className={styles.openText}>{item.text}</span>
              </button>
              {item.inChanges && <ShowInChangesButton inChanges={item.inChanges} />}
            </li>
          ))}
        </ul>
      </section>
      <NotificationsSection reviewId={review.id} />
      {branchAttributes && <BranchAttributesSection branchSpec={branchAttributes} />}
    </aside>
  );
}

/** At an entry's end, under the pointer or once a key reaches it: the thread in the Changes tab, as its file link goes. */
function ShowInChangesButton({ inChanges }: { inChanges: NonNullable<OpenItem['inChanges']> }) {
  return (
    <button type="button" className={styles.openItemChanges} aria-label="Show in Changes" data-tip="Show in Changes" data-tip-sub={inChanges.path} onClick={() => navigation.openPage(inChanges.page)}>
      <FileDiff size={13} aria-hidden />
    </button>
  );
}
