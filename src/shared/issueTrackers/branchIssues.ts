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


/** A team's branch naming that a rule could read: its word as the names write it most (`scm`), and one name as a sample. */
export interface BranchNaming {
  prefix: string;
  sample: string;
  number: string;
}

/**
 * A name that is a word of two letters or more and a number, maybe with a dash or an underscore between: `scm1234`,
 * `SCM1234-fix`, `task-1234`, `issue_12`. One letter (`v1`, `r2`) reads as a version, not an issue.
 */
const WORD_AND_NUMBER = /^([A-Za-z]{2,}[-_]?)([1-9]\d*)(?!\d)/;

/** How few names of one word make a habit worth offering, and the share of the names read they must be. */
const BRANCH_NAMING_MIN_NAMES = 3;
const BRANCH_NAMING_MIN_SHARE = 0.25;

/**
 * The word most of a repository's branch names put before a number (`scm` of `scm1234`, `task-` of `task-12`, in any
 * case), when it's a habit: at least `BRANCH_NAMING_MIN_NAMES` names and a quarter of those read. Names whose issue is
 * read already (`readsIssue`: `VCS-12-fix` writes its key) count for none. Offered as a rule, never applied by itself:
 * a number alone could be any project's. Its sample is the first such name, as the list orders them.
 */
export function suggestedBranchNaming(branchNames: readonly string[], readsIssue: (branchName: string) => boolean = () => false): BranchNaming | null {
  const byWord = new Map<string, { count: number; first: RegExpExecArray }>();
  for (const name of branchNames) {
    const match = readsIssue(name) ? null : WORD_AND_NUMBER.exec(lastPart(name));
    if (!match) continue;
    const word = match[1]!.toLowerCase();
    const seen = byWord.get(word);
    byWord.set(word, seen ? { ...seen, count: seen.count + 1 } : { count: 1, first: match });
  }
  let best: [string, { count: number; first: RegExpExecArray }] | undefined;
  for (const entry of byWord) if (!best || entry[1].count > best[1].count) best = entry;
  if (!best || best[1].count < BRANCH_NAMING_MIN_NAMES || best[1].count < branchNames.length * BRANCH_NAMING_MIN_SHARE) return null;
  const [prefix, { first }] = best;
  return { prefix, sample: `${first[1]}${first[2]}`, number: first[2]! };
}
