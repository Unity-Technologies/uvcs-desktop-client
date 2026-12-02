import type { IncomingSummary } from '@shared/domain/incoming';
import { branchLabel } from '../../lib/branchLabels';
import { pluralizeAtLeast } from '../../lib/text';
import { behindBranch } from '../pendingChanges/checkinBehind';

/**
 * What the merge page says above a merge into a workspace behind its branch (`behindBranch`), whose result will need an
 * update before it's checked in; null when it isn't behind. A workspace that has downloaded nothing is behind by the
 * whole branch, never counted.
 */
export function behindHeadNotice(summary: IncomingSummary | undefined): string | null {
  const branch = summary?.branch ?? undefined;
  const behind = behindBranch(summary, branch, false);
  if (!behind || !branch) return null;
  const name = branchLabel(branch);
  const how = 'wholeBranch' in behind ? `has nothing downloaded from ${name} yet` : `is ${pluralizeAtLeast(behind.count, behind.countCapped, 'changeset')} behind ${name}`;
  return `Your workspace ${how}. Update first to merge into the latest version.`;
}
