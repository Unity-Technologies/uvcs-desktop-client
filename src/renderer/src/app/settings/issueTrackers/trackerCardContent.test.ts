import { describe, expect, it } from 'vitest';
import type { TrackerConnection } from '@shared/domain/issueTrackers';
import { accountLines, connectSteps, disconnectQuestion, projectRows, projectsExplained, projectsSectionWords, tokenStepLead, trackerHeader, trackerStatus, unreachableWords } from './trackerCardContent';

const jira: TrackerConnection = { id: 'c1', kind: 'jiraDataCenter', server: 'https://jira.acme.com', account: { id: 'JIRAUSER10100', name: 'Ana Díaz', email: 'ana@acme.com' }, signInMethod: 'token', access: 'read', credential: 'kept' };
const github: TrackerConnection = { ...jira, id: 'c2', kind: 'github', server: 'https://github.com', scope: '*', account: { id: 'ana-diaz', name: 'Ana Díaz' } };

describe('trackerStatus', () => {
  it('is connected, calm, while the sign-in works', () => {
    expect(trackerStatus(jira, undefined)).toEqual({ tone: 'positive', label: 'Connected' });
    expect(trackerStatus({ ...jira, credential: 'session' }, { kind: 'read', projects: [] })).toEqual({ tone: 'positive', label: 'Connected' });
  });

  it('needs signing in when the credential was refused or is gone, or the projects’ read was refused', () => {
    expect(trackerStatus({ ...jira, credential: 'refused' }, undefined)).toEqual({ tone: 'caution', label: 'Needs sign-in' });
    expect(trackerStatus({ ...jira, credential: 'missing' }, undefined)).toMatchObject({ tone: 'caution' });
    expect(trackerStatus(jira, { kind: 'failed', reason: 'signInRefused' })).toMatchObject({ tone: 'caution' });
  });

  it('says the tracker can’t be reached when no project answered, where, and what that means', () => {
    expect(trackerStatus(jira, { kind: 'failed', reason: 'unreachable' })).toEqual({ tone: 'danger', label: "Can't reach Jira" });
    expect(unreachableWords(jira)).toEqual({ title: "Can't reach Jira at jira.acme.com", detail: 'Issues show as plain links until it answers.' });
  });
});

describe('trackerHeader and accountLines', () => {
  it('names the tracker, its kind and its host', () => {
    expect(trackerHeader(jira)).toEqual({ name: 'Jira', kindName: 'Jira Data Center', host: 'jira.acme.com' });
    expect(trackerHeader(github)).toEqual({ name: 'GitHub', kindName: 'GitHub', host: 'github.com' });
  });

  it('shows the email under the name, or a login that says more, never an opaque id', () => {
    expect(accountLines(jira.account)).toEqual({ name: 'Ana Díaz', detail: 'ana@acme.com' });
    expect(accountLines(github.account)).toEqual({ name: 'Ana Díaz', detail: 'ana-diaz' });
    expect(accountLines({ id: '5b10ac8d82e05b22cc7d4ef5', name: 'Ana' })).toEqual({ name: 'Ana' });
    expect(accountLines({ id: 'ana', name: 'ana' })).toEqual({ name: 'ana' });
  });
});

describe('projectRows', () => {
  const NO_BRANCH_RULE = { kind: 'jiraCloud' as const, rule: undefined, naming: null };
  const naming = { prefix: 'scm', sample: 'SCM1009636', number: '1009636' };

  it('shows each project’s key, its name and counts once read, and offers removing one only while another stays', () => {
    const answer = { kind: 'read' as const, projects: [{ project: 'VCS', access: { project: 'VCS', name: 'Version Control', openIssues: 214, assignedToYou: 6 } }, { project: 'OPS' }] };
    expect(projectRows(['VCS', 'OPS'], answer, NO_BRANCH_RULE)).toEqual([
      { project: 'VCS', label: 'VCS', name: 'Version Control', counts: '214 open · 6 assigned to you', removeLabel: 'Remove VCS' },
      { project: 'OPS', label: 'OPS', removeLabel: 'Remove OPS' },
    ]);
    expect(projectRows(['VCS'], undefined, NO_BRANCH_RULE)).toEqual([{ project: 'VCS', label: 'VCS' }]);
  });

  it('offers the branch names’ habit on every project, whose issues its numbers may be, until a rule is kept', () => {
    expect(projectRows(['VCS', 'OPS'], undefined, { ...NO_BRANCH_RULE, naming }).map((row) => row.branchNames)).toEqual([
      { kind: 'suggestion', words: 'Branches like SCM1009636 are VCS-1009636', rule: { prefix: 'scm', project: 'VCS' }, useLabel: 'Read branches like SCM1009636 as VCS-1009636' },
      { kind: 'suggestion', words: 'Branches like SCM1009636 are OPS-1009636', rule: { prefix: 'scm', project: 'OPS' }, useLabel: 'Read branches like SCM1009636 as OPS-1009636' },
    ]);
  });

  it('shows the rule kept on its project’s row, removable, and offers nothing more', () => {
    const rows = projectRows(['VCS', 'OPS'], undefined, { kind: 'jiraCloud', rule: { prefix: 'scm', project: 'OPS' }, naming });
    expect(rows.map((row) => row.branchNames)).toEqual([undefined, { kind: 'rule', words: 'Branches scm1234 → OPS-1234', removeLabel: 'Stop reading scm1234 as OPS-1234' }]);
  });

  it('names a GitHub repository’s issue as GitHub does', () => {
    expect(projectRows(['acme/game'], undefined, { kind: 'github', rule: { prefix: 'issue-', project: 'acme/game' }, naming: null })[0]!.branchNames).toMatchObject({ words: 'Branches issue-1234 → acme/game#1234' });
  });

  it('leaves out a name that only repeats the key, and counts the tracker didn’t give', () => {
    const answer = { kind: 'read' as const, projects: [{ project: 'acme/game', access: { project: 'acme/game', name: 'Acme/Game', openIssues: 42 } }] };
    expect(projectRows(['acme/game'], answer, { ...NO_BRANCH_RULE, kind: 'github' })).toEqual([{ project: 'acme/game', label: 'acme/game', counts: '42 open' }]);
  });
});

describe('projectsSectionWords', () => {
  it('names Jira projects and GitHub repositories, in the title, the add button and the field', () => {
    expect(projectsSectionWords('jiraDataCenter')).toEqual({
      title: 'Projects',
      add: 'Add a project',
      fieldLabel: 'Paste a link to any issue in the other project',
      fieldHint: 'The app reads the project from the link, and checks your sign-in can see it.',
    });
    expect(projectsSectionWords('github')).toMatchObject({ title: 'Repositories', add: 'Add a repository' });
  });
});

describe('projectsExplained', () => {
  it('says what the projects are for, with a reference as it would be written', () => {
    expect(projectsExplained('jiraCloud', ['VCS', 'OPS'])).toBe("Keys like VCS-123 in this repository's comments show as chips with the issue's title and status. Branches named for one show it in their details.");
    expect(projectsExplained('github', ['acme/game'])).toBe("#123 and links to its issues in this repository's comments show as chips with the issue's title and status.");
    expect(projectsExplained('github', ['acme/game', 'acme/tools'])).toBe("acme/game#123 and links to their issues in this repository's comments show as chips with the issue's title and status.");
  });
});

describe('disconnectQuestion', () => {
  it('says what Disconnect changes, and that the sign-in stays', () => {
    expect(disconnectQuestion('Jira')).toEqual({
      title: 'Disconnect Jira?',
      message: "Issues in this repository's comments go back to plain text. Your Jira sign-in stays for other repositories.",
      confirmLabel: 'Disconnect',
    });
  });
});

describe('connectSteps and tokenStepLead', () => {
  it('walks a link and signing in, after the tracker picked', () => {
    expect(connectSteps('link', 'Jira')).toEqual([
      { label: 'Jira', state: 'done' },
      { label: 'Link', state: 'current' },
      { label: 'Sign in', state: 'next' },
    ]);
    expect(connectSteps('signIn', 'GitHub').map((step) => step.state)).toEqual(['done', 'done', 'current']);
    // With a sign-in already there, the last step only connects.
    expect(connectSteps('signIn', 'Jira', { signedIn: true }).map((step) => step.label)).toEqual(['Jira', 'Link', 'Connect']);
  });

  it('leads with Create a token until a token is pasted, then with Sign in', () => {
    expect(tokenStepLead('')).toBe('createToken');
    expect(tokenStepLead('  ')).toBe('createToken');
    expect(tokenStepLead('abc')).toBe('signIn');
  });
});
