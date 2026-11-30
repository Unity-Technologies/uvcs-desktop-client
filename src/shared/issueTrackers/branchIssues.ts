import type { BranchNameRule, IssueTrackerKind } from '../domain/issueTrackers';
import { escapeRegExp } from '../escapeRegExp';

/**
 * What reads the issue a branch is for from its name (docs/features/issue-trackers.md, "A branch's issue"), built once
 * per binding, as a list of thousands of branches asks it for each menu. Only the name's last part is read
 * (`/main/scm1234/VCS-12-fix` is VCS-12's): a parent names its own issue.
 *
 * - A bound Jira project's key written in it, in any case, at its start or after `-`, `_` or `.`: `VCS-12`,
 *   `vcs-12-fix-login`, `fix_VCS-12`. GitHub has no key a name writes, so only its rule reads one there.
 * - Else the binding's rule (`BranchNameRule`): its word, in any case, right before the number at the name's start
 *   (`scm1234`, `SCM1234-fix`): the issue of that number in the rule's project.
 */
export function branchIssueReader(kind: IssueTrackerKind, projects: readonly string[], rule: BranchNameRule | undefined): (branchName: string) => string | null {
  const keyed = kind === 'github' || projects.length === 0 ? null : new RegExp(`(?:^|[-_.])(${projects.map(escapeRegExp).join('|')})-([1-9]\\d*)(?!\\d)`, 'i');
  const numbered = rule && projects.includes(rule.project) && rule.prefix !== '' ? new RegExp(`^${escapeRegExp(rule.prefix)}([1-9]\\d*)(?!\\d)`, 'i') : null;
  if (!keyed && !numbered) return () => null;
  return (branchName) => {
    const name = lastPart(branchName);
    const key = keyed?.exec(name);
    if (key) return `${key[1]!.toUpperCase()}-${key[2]}`;
    const number = numbered?.exec(name);
    return number ? issueKeyIn(kind, rule!.project, number[1]!) : null;
  };
}

/** The key of issue `number` in `project`: `VCS-12`, `acme/game#12`. */
export function issueKeyIn(kind: IssueTrackerKind, project: string, number: string): string {
  return kind === 'github' ? `${project.toLowerCase()}#${number}` : `${project}-${number}`;
}

function lastPart(branchName: string): string {
  return branchName.split('/').filter(Boolean).at(-1) ?? branchName;
}

