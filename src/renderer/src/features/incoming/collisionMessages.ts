import { branchLabel } from '../../lib/branchLabels';
import type { BranchIncoming, ReadOnlyXlinkStop } from '@shared/domain/incoming';
import { pluralize, pluralizeAtLeast } from '../../lib/text';

/** "2 files you changed were", "A file you changed was". */
function filesYouChanged(count: number): string {
  return count === 1 ? 'A file you changed was' : `${count} files you changed were`;
}

/** The update bar while local changes to files the branch deleted or moved block the update. */
export function blockedMessage(blockedCount: number, branch: string, pendingMergeCount: number): string {
  const blocked = `${filesYouChanged(blockedCount)} deleted or moved on ${branchLabel(branch)}.`;
  return pendingMergeCount > 0 ? `${blocked} ${pluralize(pendingMergeCount, 'other needs', 'others need')} merging.` : blocked;
}

/**
 * The update bar while read-only xlinks the update moves stop it (`ReadOnlyXlinkStop`): what to do, and the way to update
 * with the changes set aside (`bringTip`, undefined when some are inside those xlinks, which no shelve can hold).
 */
export function readOnlyXlinkBar({ xlinks, changesInside }: ReadOnlyXlinkStop, branch: string): { message: string; bringTip?: string } {
  const name = branchLabel(branch);
  if (changesInside.length > 0) {
    const message =
      changesInside.length === 1
        ? `A file you changed is in a read-only xlink ${name} moved. Undo it to update: changes there can't be kept.`
        : `${changesInside.length} files you changed are in read-only xlinks ${name} moved. Undo them to update: changes there can't be kept.`;
    return { message };
  }
  const moved = xlinks.length === 1 ? `the read-only xlink ${xlinks[0]}` : `${xlinks.length} read-only xlinks`;
  return {
    message: `${name} moved ${moved}. Updating moves your changes to a shelve and brings them back afterwards.`,
    bringTip: 'Shelves your changes, updates, then brings them back. A file changed on both sides waits for you to merge it.',
  };
}

/** The update bar otherwise: what updating does, or which merges it waits for. */
export function updateBarMessage(
  { branch, changesetCount, countCapped }: Pick<BranchIncoming, 'branch' | 'changesetCount' | 'countCapped'>,
  mergeCount: number,
  pendingMergeCount: number,
): string {
  if (mergeCount === 0) return `Update to get ${pluralizeAtLeast(changesetCount, countCapped, 'new changeset')}. Your local changes stay as they are.`;
  return mergesMessage(branch, mergeCount, pendingMergeCount);
}

/** Which of the files changed both here and on `branch` still need merging before updating, or that all are merged. */
export function mergesMessage(branch: string, mergeCount: number, pendingMergeCount: number): string {
  if (pendingMergeCount === mergeCount) {
    return mergeCount === 1
      ? `A file you changed also changed on ${branchLabel(branch)}. Merge it to update.`
      : `${mergeCount} files you changed also changed on ${branchLabel(branch)}. Merge them to update.`;
  }
  if (pendingMergeCount > 0) return `${pendingMergeCount} of ${mergeCount} conflicts with your changes still ${pendingMergeCount === 1 ? 'needs' : 'need'} merging.`;
  return mergeCount === 1 ? 'The file is merged. Update to apply it.' : `All ${mergeCount} files are merged. Update to apply them.`;
}

/** The incoming card's note on local changes the new changesets collide with, and where to sort them out. */
export function collisionNote(mergeCount: number, blockedCount: number): string {
  const count = mergeCount + blockedCount;
  const them = count === 1 ? 'it' : 'them';
  if (blockedCount === 0) return `${filesYouChanged(count)} also changed there. Merge ${them} in Incoming to update.`;
  if (mergeCount === 0) return `${filesYouChanged(count)} deleted or moved there. Shelve ${them} in Incoming to update.`;
  return `${filesYouChanged(count)} also changed, deleted or moved there. Sort ${them} out in Incoming to update.`;
}
