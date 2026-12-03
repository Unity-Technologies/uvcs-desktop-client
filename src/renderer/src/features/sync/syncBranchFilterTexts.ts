import type { Branch } from '@shared/domain/branch';
import { userFilterTexts } from '../../lib/userName';

/** What a branch's row in Sync shows, which its filter looks through: the branch and its creator. */
export function syncBranchFilterTexts(branch: Branch): string[] {
  return [branch.name, ...userFilterTexts(branch.owner)];
}
