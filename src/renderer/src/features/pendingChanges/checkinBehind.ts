import type { IncomingSummary } from '@shared/domain/incoming';
import { pluralizeAtLeast } from '../../lib/text';
import { displayName } from '../../lib/userName';

const NAMED_AUTHORS = 2;

/**
 * What the loaded branch has that the workspace doesn't: checking in updates first. Counted in changesets, or, for a
 * workspace that has downloaded nothing (`NothingDownloaded`), the whole branch, which is never counted.
 */
export type BehindBranch = { count: number; /** The incoming check stopped counting: at least `count`. */ countCapped: boolean; authors: string[] } | { wholeBranch: true };

/**
 * How far the workspace is behind the branch it checks in to, as the incoming check last saw, when checking in updates
 * first; null when it isn't behind, or `merging`: checking in completes a pending merge as it is. A partial workspace
 * checks in without updating first, so it is never behind here. One that has downloaded nothing is behind by the whole
 * branch, once the branch has anything (`NothingDownloaded`).
 */
export function behindBranch(summary: IncomingSummary | undefined, branch: string | undefined, merging: boolean): BehindBranch | null {
  if (merging || !summary || 'partial' in summary || !branch || summary.branch !== branch) return null;
  if ('nothingDownloaded' in summary) return { wholeBranch: true };
  if (summary.changesetCount === 0) return null;
  return { count: summary.changesetCount, countCapped: summary.countCapped, authors: summary.authors };
}

/**
 * "1 new changeset from Ana on this branch", "4 new changesets from Ana, Bob and 1 more on this branch"; "Nothing
 * downloaded from this branch yet" for the whole branch.
 */
export function behindDescription(behind: BehindBranch): string {
  if ('wholeBranch' in behind) return 'Nothing downloaded from this branch yet';
  const { count, countCapped, authors } = behind;
  const names = authors.map(displayName);
  const named = names.slice(0, NAMED_AUTHORS).join(', ');
  const others = names.length - NAMED_AUTHORS;
  const from = names.length === 0 ? '' : ` from ${others > 0 ? `${named} and ${others} more` : named}`;
  return `${pluralizeAtLeast(count, countCapped, 'new changeset')}${from} on this branch`;
}
