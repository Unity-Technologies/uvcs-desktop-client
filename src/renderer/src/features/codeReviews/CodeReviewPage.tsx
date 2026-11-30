import { FileDiff, MessageSquare, MoreHorizontal } from 'lucide-react';
import { useIsFetching, useQueryClient } from '@tanstack/react-query';
import { useId, useMemo, useState, type ReactNode } from 'react';
import { BranchIssueChip } from '../../components/issues/BranchIssueChip';
import { useBranchIssue } from '../../components/issues/useBranchIssue';
import type { CodeReview } from '@shared/domain/codeReview';
import { placeKey } from '../../api/queryKeys';
import { navigation } from '../../app/navigation/navigationStore';
import type { PageOf, PageProps, ReviewTab } from '../../app/navigation/pages';
import { refreshedDestinationOf } from '../../app/refresh/pageRefreshScope';
import { isShownByCodeReviewPage } from '../../app/refresh/refreshScopes';
import { conflictsCheckedIn } from './mergeConflictsKey';
import { usePlace, useWorkspaceInfo } from '../../app/workspace/useWorkspace';
import { MENU_WORDS } from '../../components/menuWords';
import { PathLabel } from '../../components/PathLabel';
import { ViewRefreshButton } from '../../components/ViewRefreshButton';
import { UserLabel } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { IconButton } from '../../ui/IconButton';
import { ActionDropdownMenu } from '../../ui/menu/ActionDropdownMenu';
import { EmptyState } from '../../ui/EmptyState';
import { RelativeTime } from '../../ui/RelativeTime';
import { SkeletonBar } from '../../ui/Skeleton';
import { tabId, tabPanelId, Tabs } from '../../ui/Tabs';
import { Stowable } from '../../ui/Stowable';
import { useDiffExpanded } from '../../components/diffExpansionStore';
import { reviewPageMenu } from './codeReviewMenu';
import { OwnReviewButton } from './OwnReviewButton';
import { reviewedCodeAction } from './reviewedCode';
import { describeTarget, reviewDiffTarget } from './reviewTarget';
import { CodeReviewStatusBadge } from './CodeReviewStatusBadge';
import { DestinationPicker } from './DestinationPicker';
import { MergeRequestStateBadge } from './MergeRequestStateBadge';
import { reviewHeadline } from './reviewHeadline';
import { useCodeReview } from './useCodeReviews';
import { ReviewConversationTab } from './conversation/ReviewConversationTab';
import { ReviewChangesTab } from './ReviewChangesTab';
import { ViewShownContext } from '../../lib/viewShown';
import { conversationFocus, conversationReplyFocus, mountedTabs, openingTab, pageAfterOpenPick, reviewTabShown } from './reviewTab';
import { ReviewTitle } from './ReviewTitle';
import { ChipOpenerContext, type ChipOpener } from '../../components/comments/chipOpener';
import { reviewedBranchOf, reviewNoun } from './mergeRequestState';
import { reviewChipPage } from './reviewChipPage';
import { useReviewChangesets } from './rounds/useReviewChangesets';
import styles from './CodeReviewPage.module.css';


/**
 * A code review: what's reviewed, by whom, and its status, then its two tabs: its conversation (what was said on it) and its
 * changes. The page names the tab it shows (`openingTab`); picking another shows the page with it, in place.
 */
export function CodeReviewPage({ page }: PageProps<'codeReview'>) {
  // Its own per page: two views kept mounted may show review pages, whose tabs' ids would clash (`KeptView`).
  const tabsId = useId();
  const { data: review, isLoading, error } = useCodeReview(page.reviewId);
  const diffExpanded = useDiffExpanded();
  const tab = openingTab(page);
  const [mountedSoFar, setMounted] = useState<readonly ReviewTab[]>([tab]);
  const mounted = mountedTabs(mountedSoFar, tab);
  if (mounted !== mountedSoFar) setMounted(mounted);

  // Not in a list already read (opened from a branch chip, the palette, a link): the page's frame, its header a skeleton.
  if (isLoading) {
    return (
      <div className={styles.page}>
        <ReviewHeaderSkeleton />
        <div className={styles.tabPanel} />
      </div>
    );
  }
  if (error || !review) return <EmptyState title="Couldn't open the review" description={error?.message} />;

  const diffTarget = reviewDiffTarget(review.target);
  return (
    <ReviewChips review={review}>
      <div className={styles.page}>
        {/* Out of sight while the review's diff is expanded, as the diff's own header is. */}
        <Stowable stowed={diffExpanded}>
          <ReviewHeader review={review} />
          <div className={styles.tabs}>
            <Tabs<ReviewTab>
              label={reviewNoun(review)}
              idPrefix={tabsId}
              value={tab}
              // A tab picked shows it as it is: what a link or a click on a thread went to stays behind.
              onChange={(value) => navigation.replacePage({ ...page, tab: value, focusThread: undefined, focusReply: undefined, focusChangeset: undefined, focusChangesets: undefined })}
              tabs={[
                { value: 'conversation', label: 'Conversation', icon: <MessageSquare size={14} />, count: review.commentCount },
                { value: 'changes', label: 'Changes', icon: <FileDiff size={14} /> },
              ]}
            />
          </div>
        </Stowable>
        {/* Each tab shown so far stays mounted, the other hidden: going back to it finds it as it was left (`mountedTabs`). */}
        {mounted.includes('conversation') && (
          <div className={styles.tabPanel} role="tabpanel" id={tabPanelId(tabsId, 'conversation')} aria-labelledby={tabId(tabsId, 'conversation')} hidden={!reviewTabShown(page, 'conversation')}>
            <ViewShownContext.Provider value={reviewTabShown(page, 'conversation')}>
              <ReviewConversationTab review={review} focusThread={conversationFocus(page)} focusReply={conversationReplyFocus(page)} onPickedInOpen={() => forgetFocus(page)} />
            </ViewShownContext.Provider>
          </div>
        )}
        {mounted.includes('changes') && (
          <div className={styles.tabPanel} role="tabpanel" id={tabPanelId(tabsId, 'changes')} aria-labelledby={tabId(tabsId, 'changes')} hidden={!reviewTabShown(page, 'changes')}>
            {diffTarget ? (
              <ViewShownContext.Provider value={reviewTabShown(page, 'changes')}>
                <ReviewChangesTab review={review} page={page} diffTarget={diffTarget} />
              </ViewShownContext.Provider>
            ) : (
              <EmptyState title="The reviewed changes are not available" description={describeTarget(review.target)} />
            )}
          </div>
        )}
      </div>
    </ReviewChips>
  );
}

/** A changeset of the review's branch named in a comment opens in its Changes (`reviewChipPage`), where the reviewer is. */
function ReviewChips({ review, children }: { review: CodeReview; children: ReactNode }) {
  const { changesets } = useReviewChangesets(review);
  const opener = useMemo<ChipOpener>(() => {
    const ids = changesets && new Set(changesets.map((changeset) => changeset.id));
    return (reference) => {
      const page = reviewChipPage(review.id, reference, ids);
      if (page) navigation.openPage(page);
      return page !== undefined;
    };
  }, [review.id, changesets]);
  return <ChipOpenerContext.Provider value={opener}>{children}</ChipOpenerContext.Provider>;
}

/** A thread picked in Open: the page forgets the one it was opened at (`pageAfterOpenPick`). */
function forgetFocus(page: PageOf<'codeReview'>): void {
  const next = pageAfterOpenPick(page);
  if (next !== page) navigation.replacePage(next);
}

/** The review's header while it's read: its two rows at their heights, a placeholder where each one's words go. */
function ReviewHeaderSkeleton() {
  return (
    <header className={styles.header} aria-busy="true" aria-label="Loading">
      <div className={`${styles.titleRow} ${styles.placeholderTitle}`}>
        <SkeletonBar width="320px" />
      </div>
      <div className={`${styles.meta} ${styles.placeholderMeta}`}>
        <SkeletonBar width="420px" />
      </div>
    </header>
  );
}

/**
 * Two rows: the title, then what's reviewed, by whom and when, its status first; a merge request's state before it,
 * and where it merges, which changes in place while it's still to merge (`reviewHeadline`, `DestinationPicker`). The actions sit at the title's end:
 * the reviewed code to the workspace, the user's own review, Refresh (others write on the review while it's open), and
 * the page's menu (`reviewPageMenu`), deleting in it.
 */
function ReviewHeader({ review }: { review: CodeReview }) {
  const place = usePlace();
  const { data: workspace } = useWorkspaceInfo();
  // The review menu's own entry (`codeReviewMenu`), as a button: the reviewer gets the code to run it, in a workspace.
  const reviewedCode = reviewedCodeAction(place, review.target, workspace?.selector);
  const ReviewedCodeIcon = reviewedCode && MENU_WORDS[reviewedCode.word].icon;
  // What Refresh reads again here (`pageRefreshScope`): its icon spins while any of it is read.
  const queryClient = useQueryClient();
  const shownByThePage = isShownByCodeReviewPage(review.id, review.target, refreshedDestinationOf(review, conflictsCheckedIn(queryClient, place)));
  const fetching = useIsFetching({ queryKey: placeKey(place), predicate: ({ queryKey }) => shownByThePage(queryKey) }) > 0;
  const headline = reviewHeadline(review);
  const issue = useBranchIssue(reviewedBranchOf(review));
  // A branch fitted to the row as every branch shown on its own is (`PathLabel`), whole in its tooltip.
  const target = review.target.kind === 'branch' ? <PathLabel path={review.target.branch} fitContent /> : <span className={styles.targetText}>{describeTarget(review.target)}</span>;

  return (
    <header className={styles.header}>
      <div className={styles.titleRow}>
        <ReviewTitle review={review} />
        <div className={styles.headerActions}>
          {reviewedCode && ReviewedCodeIcon && (
            // aria-disabled rather than disabled, so hovering still shows the tooltip saying why.
            <Button
              className={styles.reviewedCode}
              icon={<ReviewedCodeIcon size={14} />}
              aria-disabled={reviewedCode.disabledReason !== undefined || undefined}
              data-tip={reviewedCode.disabledReason ?? reviewedCode.label}
              onClick={() => reviewedCode.disabledReason === undefined && void reviewedCode.run()}
            >
              {reviewedCode.label}
            </Button>
          )}
          <OwnReviewButton review={review} />
          <ViewRefreshButton fetching={fetching} />
          <ActionDropdownMenu entries={reviewPageMenu(place, review)}>
            <IconButton icon={<MoreHorizontal size={15} />} label="More actions" />
          </ActionDropdownMenu>
        </div>
      </div>
      <div className={styles.meta}>
        {review.mergeRequest && <MergeRequestStateBadge state={review.mergeRequest.state} />}
        <CodeReviewStatusBadge status={review.status} />
        <UserLabel user={review.owner} />
        <span>{headline.verb}</span>
        {headline.destination ? (
          <>
            <span className={styles.target}>{target}</span>
            <span>into</span>
            <span className={styles.targetAndTime}>
              <span className={styles.target}>
                {headline.destination.editable ? (
                  <DestinationPicker review={review} source={headline.destination.source} destination={headline.destination.name} />
                ) : (
                  <PathLabel path={headline.destination.name} fitContent />
                )}
              </span>
              <span className={styles.dot}>·</span>
              <RelativeTime date={review.date} />
            </span>
          </>
        ) : (
          <span className={styles.targetAndTime}>
            <span className={styles.target}>{target}</span>
            <span className={styles.dot}>·</span>
            <RelativeTime date={review.date} />
          </span>
        )}
        {issue && (
          <span className={styles.issue}>
            <span className={styles.dot}>·</span>
            <BranchIssueChip issue={issue} />
          </span>
        )}
      </div>
    </header>
  );
}
