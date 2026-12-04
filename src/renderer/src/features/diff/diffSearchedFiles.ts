import type { DiffEntry } from '@shared/domain/diff';
import type { SearchedFiles } from '../findInFiles/searchedFiles';
import { diffEntryStatus } from './diffEntrySources';
import { entryWithPath } from './diffEntryKey';

/**
 * A diff's files as Find in files searches them: those its list shows (`DiffBrowser`'s `shown`), each headed as the
 * list shows it. It reads only text files (`searchPlan`): never a folder, a binary, a link or an xlink.
 */
export function diffSearchedFiles(entries: readonly DiffEntry[]): SearchedFiles<DiffEntry> {
  return {
    scope: { kind: 'diff', entries: [...entries] },
    byPath: new Map(entries.map((entry) => [entry.path, entryWithPath(entries, entry.path)!])),
    headerOf: (entry) => ({ itemType: entry.itemType, oldPath: entry.oldPath, status: diffEntryStatus(entry) }),
    fileCount: entries.filter((entry) => entry.itemType === 'file').length,
    whose: 'this diff',
  };
}
