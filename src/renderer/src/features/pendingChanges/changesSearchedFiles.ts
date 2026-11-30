import type { PendingChange } from '@shared/domain/pendingChanges';
import type { SearchedFiles } from '../findInFiles/searchedFiles';
import { changeStatus } from './changeTone';

/**
 * The pending changes as Find in files searches them (docs/features/find-in-files.md "In Changes"): those the list
 * shows, each headed as its row shows it. It reads only files (`pendingChangesSearchPlan`): never a folder or a link.
 */
export function changesSearchedFiles(changes: readonly PendingChange[]): SearchedFiles<PendingChange> {
  return {
    scope: { kind: 'pendingChanges', changes: [...changes] },
    byPath: new Map(changes.map((change) => [change.path, change])),
    headerOf: (change) => ({ itemType: change.itemType, oldPath: change.oldPath, status: changeStatus(change) }),
    fileCount: changes.filter((change) => change.itemType === 'file').length,
    whose: 'your changes',
  };
}
