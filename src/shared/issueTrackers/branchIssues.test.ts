import { describe, expect, it } from 'vitest';
import { branchIssueReader, suggestedBranchNaming } from './branchIssues';

describe('branchIssueReader', () => {
  it('reads a bound Jira key a branch name writes, in any case, at its start or after a separator', () => {
    const issueOf = branchIssueReader('jiraCloud', ['VCS', 'OPS'], undefined);
    expect(issueOf('/main/VCS-1009636')).toBe('VCS-1009636');
    expect(issueOf('/main/vcs-12-fix-login')).toBe('VCS-12');
    expect(issueOf('/main/fix_OPS-7')).toBe('OPS-7');
    expect(issueOf('/main/release.VCS-3')).toBe('VCS-3');
  });

  it('reads no key of another project, inside a word, or with a longer number', () => {
    const issueOf = branchIssueReader('jiraDataCenter', ['VCS'], undefined);
    expect(issueOf('/main/ABC-12')).toBeNull();
    expect(issueOf('/main/XVCS-12')).toBeNull();
    expect(issueOf('/main/VCS-012')).toBeNull();
    expect(issueOf('/main')).toBeNull();
  });

  it('reads only the name’s last part: a child branch is for its own issue', () => {
    const issueOf = branchIssueReader('jiraCloud', ['VCS'], { prefix: 'scm', project: 'VCS' });
    expect(issueOf('/main/scm1009612/scm1009625')).toBe('VCS-1009625');
    expect(issueOf('/main/VCS-1/feature')).toBeNull();
  });

  it('reads the rule’s word and number, in any case, as an issue of its project', () => {
    const issueOf = branchIssueReader('jiraCloud', ['VCS'], { prefix: 'scm', project: 'VCS' });
    expect(issueOf('/main/SCM1009636')).toBe('VCS-1009636');
    expect(issueOf('/main/scm1009627')).toBe('VCS-1009627');
    expect(issueOf('/main/scm12-fix-login')).toBe('VCS-12');
    expect(issueOf('/main/scm')).toBeNull();
    expect(issueOf('/main/scmx12')).toBeNull();
    expect(issueOf('/main/myscm12')).toBeNull();
  });

  it('prefers a key the name writes over the rule', () => {
    const issueOf = branchIssueReader('jiraCloud', ['VCS', 'OPS'], { prefix: 'scm', project: 'VCS' });
    expect(issueOf('/main/scm12-OPS-7')).toBe('OPS-7');
  });

  it('ignores a rule whose project the binding no longer has', () => {
    expect(branchIssueReader('jiraCloud', ['OPS'], { prefix: 'scm', project: 'VCS' })('/main/scm12')).toBeNull();
  });

  it('takes the rule’s word as written, not as a pattern', () => {
    const issueOf = branchIssueReader('jiraCloud', ['VCS'], { prefix: 'task.', project: 'VCS' });
    expect(issueOf('/main/task.12')).toBe('VCS-12');
    expect(issueOf('/main/taskx12')).toBeNull();
  });

  it('reads GitHub issues only by the rule, as its keys never show in names', () => {
    expect(branchIssueReader('github', ['acme/game'], undefined)('/main/acme/game#12')).toBeNull();
    expect(branchIssueReader('github', ['acme/game'], { prefix: 'issue-', project: 'acme/game' })('/main/issue-12')).toBe('acme/game#12');
  });
});

describe('suggestedBranchNaming', () => {
  it('finds the word most branch names put before a number, in any case, with a sample', () => {
    expect(suggestedBranchNaming(['/main/SCM1009636', '/main/scm1009627', '/main/scm1009612/scm1009625', '/main/release', '/main/fix-login'])).toEqual({ prefix: 'scm', sample: 'SCM1009636', number: '1009636' });
  });

  it('offers nothing for a word too few names use, or a small share of them', () => {
    expect(suggestedBranchNaming(['/main/scm1', '/main/scm2'])).toBeNull();
    expect(suggestedBranchNaming(['/main/scm1', '/main/scm2', '/main/scm3', ...Array.from({ length: 10 }, (_, index) => `/main/fix-login-${index}`)])).toBeNull();
  });

  it('reads no habit in a number alone', () => {
    expect(suggestedBranchNaming(['/main/12', '/main/13', '/main/14'])).toBeNull();
  });

  it('takes a dash or an underscore into the word, and leaves out one letter, which reads as a version', () => {
    expect(suggestedBranchNaming(['/main/task-12-fix', '/main/TASK-13', '/main/task-14'])).toEqual({ prefix: 'task-', sample: 'task-12', number: '12' });
    expect(suggestedBranchNaming(['/main/issue_1', '/main/issue_2', '/main/issue_3'])).toMatchObject({ prefix: 'issue_' });
    expect(suggestedBranchNaming(['/main/v1', '/main/v2', '/main/v3'])).toBeNull();
  });

  it('leaves out names whose issue is read already, as a bound key', () => {
    const readsKey = branchIssueReader('jiraCloud', ['VCS'], undefined);
    expect(suggestedBranchNaming(['/main/vcs-1', '/main/vcs-2', '/main/vcs-3'], (name) => readsKey(name) !== null)).toBeNull();
  });

  it('takes the most common word when names use several', () => {
    expect(suggestedBranchNaming(['/main/bug1', '/main/scm2', '/main/scm3', '/main/scm4', '/main/bug5'])).toMatchObject({ prefix: 'scm' });
  });
});
