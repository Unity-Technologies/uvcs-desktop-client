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
      /** The issue's title: in the key's tooltip always, under the key only when `showsTitle`. */
      title: string;
      /** Whether the card shows the title: not when the text shown above already says it (the branch's comment copies it, often). */
      showsTitle: boolean;
      status: string;
      tone: IssueStatusTone;
      /** Who has it, in words: "Assigned to" and their name, or "Unassigned". */
      who: { lead: string; name?: string };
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

/**
 * `shownAbove`: what the place already shows of the work, the branch's comment or the review's title, whose words the
 * issue's title often repeats.
 */
export function branchIssueSectionOf(key: string, read: IssueRead | undefined, connection: Pick<TrackerConnection, 'kind' | 'credential'>, shownAbove: string): BranchIssueSection {
  const openLabel = `Open ${key} in ${TRACKER_GRAMMARS[connection.kind].name}`;
  // A sign-in to renew answers before anything is read: nothing will be.
  const why = issueCard({ key, bare: false }, connection, read).meta[0];
  if (read?.kind === 'found' && connection.credential !== 'refused' && connection.credential !== 'missing') {
    const { issue } = read;
    const tracker = TRACKER_GRAMMARS[connection.kind].name;
    const source = issue.type && issue.type !== 'Issue' ? `${tracker} · ${issue.type}` : tracker;
    return { body: 'card', key, source, mark: issueTypeMark(issue.type), title: issue.title, showsTitle: !saysTheSame(shownAbove, issue.title), status: issue.status, tone: statusTone(issue.statusCategory), who: issue.assignee ? { lead: 'Assigned to', name: issue.assignee.name } : { lead: 'Unassigned' }, openLabel };
  }
  if (read === undefined && why === undefined) return { body: 'reading' };
  return { body: 'unread', key, why: why ?? `Couldn't read it from ${TRACKER_GRAMMARS[connection.kind].name}`, openLabel };
}

/** Letters and digits alone, in lower case: "[Desktop] Align the link" and "desktop align the link" read the same. */
function wordsOf(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

/** Whether a text shown already holds the issue's title, in other punctuation or case ("SCM12 - Fix it" holds "Fix it"). */
function saysTheSame(shown: string, title: string): boolean {
  const words = wordsOf(title);
  return words !== '' && ` ${wordsOf(shown)} `.includes(` ${words} `);
}
