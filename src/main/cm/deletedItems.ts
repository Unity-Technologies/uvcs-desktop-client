import type { DeletedItem } from '@shared/domain/deletedItem';
import type { QueryFilter } from '@shared/domain/query';
import { repositorySpec } from '@shared/domain/specs';
import { withForwardSlashes } from '../files/workspacePaths';
import { findArgs } from './findQuery';
import { foundObjects } from './foundObjects';
import { integerValue } from './formatRecords';
import { PrintedWorkspacePaths } from './printedWorkspacePaths';

/** A deletion as `cm find removed` prints it, its path still as printed (`deletedItemPathReader`). */
export type FoundDeletedItem = Omit<DeletedItem, 'path'> & { printedPath: string };

/**
 * Deletions, one record each. `{changeset}` and `{branch}` are those of the folder revision that lost the item: the
 * changeset that deleted it. `{comment}` is not that changeset's comment, so it isn't read.
 */
export const FOUND_DELETED_ITEMS = foundObjects(
  'removed',
  ['id', 'itemid', 'path', 'changeset', 'branch', 'owner', 'date', 'repname', 'repserver'],
  (value): FoundDeletedItem => ({
    id: integerValue(value('id')),
    itemId: integerValue(value('itemid')),
    printedPath: value('path'),
    changesetId: integerValue(value('changeset')),
    branch: value('branch').replace(/^br:/, ''),
    owner: value('owner'),
    date: value('date'),
    repository: repositorySpec(value('repname'), value('repserver')),
  }),
);

/**
 * `cm find removed` of the deletions `filter` keeps (a date, owners, `limit`). `cm` sorts no deletion ("The object
 * type removed cannot order by date"), so a `limit` keeps whichever it reads first.
 */
export function deletedItemsArgs(filter: QueryFilter, repository?: string): string[] {
  return findArgs(FOUND_DELETED_ITEMS, filter, null, [], repository);
}

/**
 * Reads a printed path as the repository's (`src/Enemy.cs`). In a workspace `cm` prints where the item would be on
 * disk (`C:\wks\game\src\Enemy.cs`), even with `on repository`; outside one, its server path with the OS's separator
 * (`\src\Enemy.cs` on Windows). Composed (NFC): macOS's `cm` prints names decomposed.
 */
export function deletedItemPathReader(workspacePath: string | undefined, platform: NodeJS.Platform = process.platform, resolvedRoot?: string): (printed: string) => string {
  if (workspacePath !== undefined) {
    const printed = new PrintedWorkspacePaths(workspacePath, platform, resolvedRoot);
    return (path) => printed.relative(path).normalize('NFC');
  }
  return (path) => withForwardSlashes(path, platform).replace(/^\//, '').normalize('NFC');
}

/** The deletion with its path read as the repository's. */
export function deletedItemOf({ printedPath, ...deletion }: FoundDeletedItem, pathOf: (printed: string) => string): DeletedItem {
  return { ...deletion, path: pathOf(printedPath) };
}
