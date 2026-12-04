import { describe, expect, it } from 'vitest';
import type { Issue, IssueRead } from '@shared/domain/issueTrackers';
import { branchIssueSectionOf, issueTypeMark } from './branchIssueSection';

const jira = { kind: 'jiraCloud' as const, credential: 'kept' as const };
const ISSUE: Issue = { key: 'VCS-12', title: 'Keep the selection', status: 'In Progress', statusCategory: 'inProgress', type: 'Bug', assignee: { id: 'l', name: 'Lena Marsh' }, url: 'https://x.atlassian.net/browse/VCS-12' };
const found: IssueRead = { key: 'VCS-12', kind: 'found', issue: ISSUE };

describe('branchIssueSectionOf', () => {
  it('shows the issue at a glance once read: its key and type, title, status and who it’s assigned to', () => {
    expect(branchIssueSectionOf('VCS-12', found, jira, '')).toEqual({
      body: 'card',
      key: 'VCS-12',
      source: 'Jira · Bug',
      mark: 'bug',
      title: 'Keep the selection',
      showsTitle: true,
      status: 'In Progress',
      tone: 'accent',
      who: { lead: 'Assigned to', name: 'Lena Marsh' },
      openLabel: 'Open VCS-12 in Jira',
    });
  });

  it('leaves out a type that says nothing more, and says when no one has it', () => {
    expect(branchIssueSectionOf('acme/game#3', { key: 'acme/game#3', kind: 'found', issue: { ...ISSUE, key: 'acme/game#3', type: 'Issue', assignee: null } }, { ...jira, kind: 'github' }, '')).toMatchObject({
      source: 'GitHub',
      mark: 'issue',
      who: { lead: 'Unassigned' },
      openLabel: 'Open acme/game#3 in GitHub',
    });
  });

  it('tones the status by its category: started as the accent, finished as success, the rest neutral', () => {
    const toneOf = (statusCategory: Issue['statusCategory']) => (branchIssueSectionOf('VCS-12', { ...found, issue: { ...ISSUE, statusCategory } }, jira, '') as { tone: string }).tone;
    expect(['todo', 'inProgress', 'done', 'canceled'].map((category) => toneOf(category as Issue['statusCategory']))).toEqual(['neutral', 'accent', 'success', 'neutral']);
  });

  it('marks an issue by its type, any type it doesn’t know as a plain issue', () => {
    expect(['Bug', 'Story', 'Epic', 'Task', 'Sub-task', 'Pull request', 'Issue', 'Spike'].map(issueTypeMark)).toEqual(['bug', 'story', 'epic', 'task', 'task', 'pullRequest', 'issue', 'issue']);
  });

  it('leaves out of the card a title the text shown above already says, in any case or punctuation, keeping it for the tooltip', () => {
    const titled = { ...found, issue: { ...ISSUE, title: '[Desktop] Align the changeset link' } };
    expect(branchIssueSectionOf('VCS-12', titled, jira, '[Desktop] Align the changeset link')).toMatchObject({ title: '[Desktop] Align the changeset link', showsTitle: false });
    expect(branchIssueSectionOf('VCS-12', titled, jira, 'SCM12 - [desktop] align the changeset link')).toMatchObject({ showsTitle: false });
    expect(branchIssueSectionOf('VCS-12', titled, jira, 'Align the changeset')).toMatchObject({ showsTitle: true });
    expect(branchIssueSectionOf('VCS-12', titled, jira, 'Realign the changeset link')).toMatchObject({ showsTitle: true });
  });

  it('waits for the read', () => {
    expect(branchIssueSectionOf('VCS-12', undefined, jira, '')).toEqual({ body: 'reading' });
  });

  it('shows the key and why there’s nothing more: no such issue, the tracker out of reach, a sign-in to renew', () => {
    expect(branchIssueSectionOf('VCS-99', { key: 'VCS-99', kind: 'missing' }, jira, '')).toEqual({ body: 'unread', key: 'VCS-99', why: 'No issue VCS-99', openLabel: 'Open VCS-99 in Jira' });
    expect(branchIssueSectionOf('VCS-12', { key: 'VCS-12', kind: 'unreadable', reason: 'unreachable' }, jira, '')).toMatchObject({ why: "Jira couldn't be reached" });
    expect(branchIssueSectionOf('VCS-12', undefined, { ...jira, credential: 'refused' }, '')).toMatchObject({ body: 'unread', why: 'Sign in to Jira again to see it' });
  });
});
