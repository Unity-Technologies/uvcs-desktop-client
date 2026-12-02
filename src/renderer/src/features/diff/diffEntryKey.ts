import type { DiffEntry } from '@shared/domain/diff';

const DELETED_SUFFIX = '\0deleted';

/**
 * The key of a diff entry's row: its path, except for the deleted item of a path that holds another one
 * (`DiffEntry.replaced`), which would share the key of the item that replaced it.
 */
export function diffEntryKey(entry: DiffEntry): string {
  return entry.replaced && entry.status === 'deleted' ? entry.path + DELETED_SUFFIX : entry.path;
}

/** The path a `diffEntryKey` is of. */
export function pathOfDiffEntryKey(key: string): string {
  return key.endsWith(DELETED_SUFFIX) ? key.slice(0, -DELETED_SUFFIX.length) : key;
}

/**
 * The entry a path names: the item now at it when a path holds two (`DiffEntry.replaced`), else the one entry it has,
 * whatever its status.
 */
export function entryWithPath<T extends Pick<DiffEntry, 'path'> & { status?: DiffEntry['status'] }>(entries: readonly T[], path: string): T | undefined {
  return entries.find((entry) => entry.path === path && entry.status !== 'deleted') ?? entries.find((entry) => entry.path === path);
}
