import type { IssueRead, IssueStatusCategory, TrackerConnection } from '@shared/domain/issueTrackers';
import { TRACKER_GRAMMARS } from '@shared/issueTrackers/trackerGrammars';
import { issueCard } from './issueChipShape';

/**
 * What a branch's Issue section shows (docs/features/issue-trackers.md, "A branch's issue"): the issue at a glance once
 * read (its type's mark, its key, where it lives, its status, its title, who has it), a placeholder while it's read, or its key with why there's nothing more (no sign-in, no such issue, the tracker
 * out of reach). Every case opens the issue's page.
 */
export type BranchIssueSection =
  | { body: 'reading' }
  | {
      body: 'card';
      key: string;
      /** Where it lives and what it is: "Jira · Bug"; the tracker alone when its type says nothing more ("Issue"). */
      source: string;
      /** The mark of its type, beside the key. */
      mark: IssueTypeMark;
      title: string;
      status: string;
      tone: IssueStatusTone;
      /** Who it's assigned to; none when no one is. */
      assignee: string | null;
      /** In words, for the link: "Open VCS-12 in Jira". */
      openLabel: string;
    }
  | { body: 'unread'; key: string; why: string; openLabel: string };

/** The mark of an issue's type: the types every Jira site starts with, GitHub's pull requests, any other a plain issue. */
export type IssueTypeMark = 'bug' | 'story' | 'epic' | 'task' | 'pullRequest' | 'issue';

/** The tone of an issue's status pill, by its category: started reads as the accent, finished as success. */
export type IssueStatusTone = 'neutral' | 'accent' | 'success';

export function issueTypeMark(type: string): IssueTypeMark {
  switch (type.toLowerCase()) {
    case 'bug':
      return 'bug';
    case 'story':
      return 'story';
    case 'epic':
      return 'epic';
    case 'task':
    case 'sub-task':
    case 'subtask':
      return 'task';
    case 'pull request':
      return 'pullRequest';
    default:
      return 'issue';
  }
}

function statusTone(category: IssueStatusCategory): IssueStatusTone {
  return category === 'inProgress' ? 'accent' : category === 'done' ? 'success' : 'neutral';
}

export function branchIssueSectionOf(key: string, read: IssueRead | undefined, connection: Pick<TrackerConnection, 'kind' | 'credential'>): BranchIssueSection {
  const openLabel = `Open ${key} in ${TRACKER_GRAMMARS[connection.kind].name}`;
  // A sign-in to renew answers before anything is read: nothing will be.
  const why = issueCard({ key, bare: false }, connection, read).meta[0];
  if (read?.kind === 'found' && connection.credential !== 'refused' && connection.credential !== 'missing') {
    const { issue } = read;
    const tracker = TRACKER_GRAMMARS[connection.kind].name;
    const source = issue.type && issue.type !== 'Issue' ? `${tracker} · ${issue.type}` : tracker;
    return { body: 'card', key, source, mark: issueTypeMark(issue.type), title: issue.title, status: issue.status, tone: statusTone(issue.statusCategory), assignee: issue.assignee?.name ?? null, openLabel };
  }
  if (read === undefined && why === undefined) return { body: 'reading' };
  return { body: 'unread', key, why: why ?? `Couldn't read it from ${TRACKER_GRAMMARS[connection.kind].name}`, openLabel };
}
