import { Bug, BookOpen, CircleDot, ExternalLink, GitPullRequest, SquareCheck, User, Zap, type LucideIcon } from 'lucide-react';
import { api } from '../../api/client';
import { DetailsBadge } from '../../ui/DetailsBadge';
import { DetailsSection, DetailsSkeleton } from '../../ui/DetailsSection';
import { branchIssueSectionOf, type IssueTypeMark } from './branchIssueSection';
import { issueUrlToOpen } from './issueChipShape';
import type { BranchIssue } from './useBranchIssue';
import styles from './IssueDetailsSection.module.css';

const TYPE_ICONS: Record<IssueTypeMark, LucideIcon> = { bug: Bug, story: BookOpen, epic: Zap, task: SquareCheck, pullRequest: GitPullRequest, issue: CircleDot };

interface IssueGlanceProps {
  issue: BranchIssue;
  /** What the place shows of the work already (the branch's comment, the review's title): the issue's title isn't repeated. */
  shownAbove: string;
}

/** A branch's issue as a section of its details, above its merge request. */
export function IssueDetailsSection({ issue, shownAbove }: IssueGlanceProps) {
  return (
    <DetailsSection title="Issue">
      <IssueGlance issue={issue} shownAbove={shownAbove} />
    </DetailsSection>
  );
}

/**
 * A branch's issue at a glance, wherever a section shows it (a details panel, a review's side column):
 * `branchIssueSectionOf` decides what it says: its type's mark, its key as the link that opens it, where it lives, its
 * status; its title; who has it. Or its key and why there's nothing more.
 */
export function IssueGlance({ issue, shownAbove }: IssueGlanceProps) {
  const section = branchIssueSectionOf(issue.key, issue.read, issue.tracker.connection, shownAbove);
  const open = (): void => void api.system.openExternal(issueUrlToOpen(issue.read, issue.key, issue.tracker.reader.issueUrl));
  const keyLink = (key: string, label: string, title?: string) => (
    <button type="button" className={styles.keyLink} aria-label={label} data-tip={title ?? label} data-tip-sub={title && label} onClick={open}>
      {key}
      <ExternalLink size={12} aria-hidden />
    </button>
  );
  if (section.body === 'reading') return <DetailsSkeleton rows={2} />;
  if (section.body === 'unread') {
    return (
      <div className={styles.head}>
        <div className={styles.identity}>
          {keyLink(section.key, section.openLabel)}
          <span className={styles.source}>{section.why}</span>
        </div>
      </div>
    );
  }
  const TypeIcon = TYPE_ICONS[section.mark];
  return (
    <div className={styles.glance}>
      <div className={styles.head}>
        <span className={styles.typeMark} data-mark={section.mark}>
          <TypeIcon size={15} aria-hidden />
        </span>
        <div className={styles.identity}>
          {keyLink(section.key, section.openLabel, section.title)}
          <span className={styles.source}>{section.source}</span>
        </div>
        <DetailsBadge tone={section.tone} shrinks>
          <CircleDot size={11} strokeWidth={2.25} aria-hidden />
          <span>{section.status}</span>
        </DetailsBadge>
      </div>
      {section.showsTitle && <p className={styles.title}>{section.title}</p>}
      <p className={styles.assignee}>
        <User size={13} aria-hidden />
        {section.assignee ? (
          <span>
            Assigned to <span className={styles.who}>{section.assignee}</span>
          </span>
        ) : (
          <span>Unassigned</span>
        )}
      </p>
    </div>
  );
}
