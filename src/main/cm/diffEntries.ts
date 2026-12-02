import type { DiffEntry, DiffStatus, PermissionsChange } from '@shared/domain/diff';
import type { ItemType } from '@shared/domain/pendingChanges';
import { comparePaths } from '@shared/pathOrder';
import type { CmClient, CmRecordsOptions } from './CmClient';
import { FIND_DATE_FORMAT } from './findQuery';
import { recordFormat, unquoted, type ReadRecord } from './formatRecords';

/**
 * `--format` for `cm diff --repositorypaths` that `readDiffEntry` understands. `{repository}` is the repository of
 * each item's revisions: under an xlink, the xlinked one. `{srcfsprotection}` and `{fsprotection}` are the item's file
 * permissions before and after (`-rw-r--r--`, nothing where none is set). `{date}` is when the revision `{revid}` names
 * was made, read with the rest of it: no other command asks the server for it. `cm diff` prints the paths, the
 * repository, the permissions and the date between double quotes, which are no part of them.
 */
export const DIFF_FORMAT = recordFormat(['status', 'path', 'srccmpath', 'baserevid', 'revid', 'type', 'repository', 'srcfsprotection', 'fsprotection', 'date']);

/**
 * `cm diff` of `specs`, printed for `readDiffEntry`: its dates in the round-trip format of `cm find`
 * (`FIND_DATE_FORMAT`), which the renderer parses, rather than the one `cm`'s own config may set.
 */
export function diffCommand(specs: readonly string[]): string[] {
  return ['diff', ...specs, '--repositorypaths', `--format=${DIFF_FORMAT}`, `--dateformat=${FIND_DATE_FORMAT}`];
}

const STATUSES: Record<string, DiffStatus> = { A: 'added', C: 'changed', D: 'deleted', M: 'moved' };
const ITEM_TYPES: Record<string, ItemType> = { F: 'file', B: 'binaryFile', D: 'directory', X: 'xlink' };

/**
 * The items `cm diff` tells changed between `specs` (two changesets, a branch, a shelve), read as they arrive: a
 * changeset touching most of a big tree prints about 130 bytes a file.
 */
export async function queryDiffEntries(cm: Pick<CmClient, 'queryRecords'>, specs: string[], options: CmRecordsOptions): Promise<DiffEntry[]> {
  return mergedDiffEntries(await cm.queryRecords(diffCommand(specs), readDiffEntry, options));
}

/**
 * The entries of `cm diff`, sorted by path. `cm` reports a moved-and-changed item twice (M and C): one "moved" entry
 * that keeps the content change's revisions. A deleted item and another put at its path (D and A, two item ids) stay
 * two entries, the deleted one first, each marked `replaced`: different items never share a row.
 */
export function mergedDiffEntries(entries: readonly DiffEntry[]): DiffEntry[] {
  const entriesByPath = new Map<string, DiffEntry[]>();
  for (const entry of entries) {
    const atPath = entriesByPath.get(entry.path);
    if (atPath) atPath.push(entry);
    else entriesByPath.set(entry.path, [entry]);
  }
  const merged = [...entriesByPath.values()].flatMap((atPath) => markReplaced(mergeMovedAndChanged(atPath)));
  return merged.sort((a, b) => comparePaths(a.path, b.path) || Number(b.status === 'deleted') - Number(a.status === 'deleted'));
}

/** One record of `DIFF_FORMAT`; none for a status `cm` has no word for here. */
export const readDiffEntry: ReadRecord<DiffEntry> = ([
  statusCode = '',
  quotedPath = '',
  quotedSourcePath = '',
  baseRevision = '',
  revision = '',
  typeCode = '',
  quotedRepository = '',
  quotedPermissionsBefore = '',
  quotedPermissionsAfter = '',
  quotedDate = '',
]) => {
  const [path, sourcePath, repository] = [unquoted(quotedPath), unquoted(quotedSourcePath), unquoted(quotedRepository)];
  const status = STATUSES[statusCode];
  if (!status) return undefined;

  const itemType = ITEM_TYPES[typeCode] ?? 'file';
  const revisionId = Number(revision);
  const baseRevisionId = Number(baseRevision);
  const entry: DiffEntry = {
    status,
    path: withoutLeadingSlash(path),
    oldPath: status === 'moved' && sourcePath ? withoutLeadingSlash(sourcePath) : undefined,
    itemType,
    ...sidesOf(status, baseRevisionId, revisionId),
    repository,
    date: madeARevision(status, baseRevisionId) ? revisionDate(unquoted(quotedDate)) : undefined,
  };
  if (!onlyPermissionsChanged(status, itemType, baseRevisionId, revisionId)) return entry;
  return { ...entry, permissionsChange: permissionsChange(unquoted(quotedPermissionsBefore), unquoted(quotedPermissionsAfter)) };
};

/**
 * `cm` reports a deleted item's last revision as `revid`, and an item without a base revision, a pure move or a change
 * of its permissions alone (`onlyPermissionsChanged`), as its one revision on both sides.
 */
function sidesOf(status: DiffStatus, baseRevisionId: number, revisionId: number): Pick<DiffEntry, 'baseRevisionId' | 'revisionId'> {
  if (status === 'deleted') return { baseRevisionId: revisionId, revisionId: -1 };
  if ((status === 'moved' || status === 'changed') && baseRevisionId === -1) return { baseRevisionId: revisionId, revisionId };
  return { baseRevisionId, revisionId };
}

/**
 * Whether a changed item kept its content and changed only its file permissions: `cm` gives a change without a content
 * change no base revision. A changed xlink has no revisions at all: where it points changed, not its permissions.
 */
function onlyPermissionsChanged(status: DiffStatus, itemType: DiffEntry['itemType'], baseRevisionId: number, revisionId: number): boolean {
  return status === 'changed' && itemType !== 'xlink' && baseRevisionId === -1 && revisionId !== -1;
}

/**
 * Whether the change made the revision `cm` dates: an added item, or one whose content changed (it has a base). A
 * deleted item's date is its last revision's, and a pure move's or a change of permissions alone's is the one revision
 * it already had: all from before the change, so a list sorted by date would put a file deleted in the newest
 * changeset among the oldest. They get no date, and go last, as a deleted file does in Changes.
 */
function madeARevision(status: DiffStatus, baseRevisionId: number): boolean {
  return status === 'added' || (status !== 'deleted' && baseRevisionId !== -1);
}

/**
 * The date `cm` printed for an item's revision; undefined where it printed none (an xlink, an item without a revision)
 * or the empty date it gives a revision it has no details of (`DateTime.MinValue`, `0001-01-01T00:00:00.0000000`).
 */
function revisionDate(printed: string): string | undefined {
  return printed && !printed.startsWith('0001-') ? printed : undefined;
}

function permissionsChange(before: string, after: string): PermissionsChange {
  return { before: before || null, after: after || null };
}

/** The entries of one path, one a status (`cm` repeats some); the moved one and the changed one (one item) made one. */
function mergeMovedAndChanged(listed: readonly DiffEntry[]): DiffEntry[] {
  const atPath = listed.filter((entry, index) => listed.findIndex((other) => other.status === entry.status) === index);
  const moved = atPath.find((entry) => entry.status === 'moved');
  const changed = atPath.find((entry) => entry.status === 'changed');
  if (!moved || !changed) return [...atPath];
  const merged = { ...moved, baseRevisionId: changed.baseRevisionId, revisionId: changed.revisionId, date: changed.date };
  return [merged, ...atPath.filter((entry) => entry !== moved && entry !== changed)];
}

/** Marks `DiffEntry.replaced` on the deleted and the added entry of a path that holds both. */
function markReplaced(atPath: DiffEntry[]): DiffEntry[] {
  const isReplaced = atPath.some((entry) => entry.status === 'deleted') && atPath.some((entry) => entry.status === 'added');
  return isReplaced ? atPath.map((entry) => (entry.status === 'deleted' || entry.status === 'added' ? { ...entry, replaced: true } : entry)) : atPath;
}

function withoutLeadingSlash(path: string): string {
  return path.replace(/^\//, '');
}
