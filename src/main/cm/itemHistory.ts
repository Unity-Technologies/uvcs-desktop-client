import type { ItemHistory, ItemPathChange, ItemRevision } from '@shared/domain/history';
import type { ItemType } from '@shared/domain/pendingChanges';
import type { RevisionRef } from '@shared/domain/revision';
import { repositorySpec, spec } from '@shared/domain/specs';
import type { RevisionFile } from '../files/WorkspaceCopies';
import { toAbsolutePath } from '../files/workspacePaths';
import { integerValue, layoutFormat, recordFormat, type ReadRecord, type RecordLayout } from './formatRecords';
import { isOrganizationIdServer } from './organizationIds';
import { onLinksThemselves } from './symlinkArgs';

const ITEM_TYPES: Record<string, ItemType> = { txt: 'file', bin: 'binaryFile', dir: 'directory' };

/** The item whose history is read: a workspace's file, or the item a revision is of. */
export type HistoryItem = { workspacePath: string; path: string } | { revision: RevisionRef };

/**
 * What `cm history` reads: the workspace's file, or the item a revision is of, which a workspace may not have (moved,
 * deleted, not loaded) and a repository explored without one reads too. By its id in its repository, as no repository
 * path reaches through an xlink (`serverpath:/lib/a.cs#cs:12` finds nothing when `lib` is one).
 */
export function itemHistoryTarget(item: HistoryItem): string {
  return 'revision' in item ? `rev:${spec.revision(item.revision)}` : toAbsolutePath(item.workspacePath, item.path);
}

/** What `itemHistoryArgs` prints of each record. */
const HISTORY_FIELDS = ['changesetid', 'date:o', 'branch', 'owner', 'comment', 'repository', 'server', 'path', 'itemid', 'size', 'datastatus'] as const;

type HistoryField = (typeof HISTORY_FIELDS)[number];

/** One record of the history: a revision, or a move or removal (`isRevision` false). */
export interface HistoryRecord {
  isRevision: boolean;
  changesetId: number;
  date: string;
  /** A revision's branch; what a move or removal did, in `cm`'s words ("Moved from /a to /b", "Removed /a"). */
  branch: string;
  owner: string;
  comment: string;
  repository: string;
  server: string;
  /** The item's path or spec as `cm history` was given it. */
  path: string;
  /** -1 for a move or removal. */
  itemId: number;
  size: number;
}

export const HISTORY_RECORDS: RecordLayout<HistoryRecord, HistoryField> = {
  fields: HISTORY_FIELDS,
  read: (value) => ({
    isRevision: value('datastatus') !== '',
    changesetId: integerValue(value('changesetid')),
    date: value('date:o'),
    branch: value('branch'),
    owner: value('owner'),
    comment: value('comment'),
    repository: value('repository'),
    server: value('server'),
    path: value('path'),
    itemId: integerValue(value('itemid')),
    size: Math.max(0, integerValue(value('size'))),
  }),
};

/**
 * `cm history --moveddeleted --format`: the item's revisions, moves and removals, each a record read as it arrives
 * (`queryRecords`): a file changed in thousands of changesets prints MBs. Not `--xml`, whose writer fails on the
 * first comment holding a control character ("'␐', hexadecimal value 0x10, is an invalid character"), which some
 * comments of old repositories do. A move or a removal is the record without `{datastatus}` (and without `{itemid}`),
 * whose `{branch}` says what it did; `--format` has no revision type, which `itemRevisionsArgs` reads instead.
 * `{date:o}`: an ISO 8601 date with its offset.
 */
export function itemHistoryArgs(target: string): string[] {
  return onLinksThemselves('history', target, '--moveddeleted', layoutFormat(HISTORY_RECORDS));
}

/**
 * `cm history` has neither revision ids, parents nor revision types: one `cm find revision` of the item it names adds
 * them. Null for a history without revisions.
 */
export function itemRevisionsArgs(records: readonly HistoryRecord[]): string[] | null {
  const revision = records.find((record) => record.itemId >= 0);
  if (!revision) return null;
  const repository = repositorySpec(revision.repository, revision.server);
  return [
    'find',
    'revision',
    `where itemid = ${revision.itemId} on repository '${repository}'`,
    `--format=${recordFormat(['changeset', 'id', 'parent', 'type'])}`,
    '--nototal',
  ];
}

/**
 * The item the workspace has (`cm ls` reads the workspace, not the server): its revision, the repository it lives
 * in, named as people do (`rep:game@AcmeStudio@unity`), and the size and hash it was loaded with, which tell whether
 * the disk still holds it (`WorkspaceCopies`). The item itself comes first.
 */
export function workspaceItemArgs(absolutePath: string): string[] {
  return onLinksThemselves('ls', absolutePath, `--format=${recordFormat(['revid', 'repspec', 'hash', 'size'])}`);
}

export interface WorkspaceItem {
  /** Undefined for an item the workspace has no revision of. */
  revisionId?: number;
  repository: string;
  /** The loaded revision's MD5, base64, as `cm` keeps it (a checkout's is the disk's). */
  hash?: string;
  /** The loaded revision's size. */
  size?: number;
}

/** The item `workspaceItemArgs` lists first; none for a record without a repository. */
export const readWorkspaceItem: ReadRecord<WorkspaceItem> = ([revision = '', repository = '', hash = '', size = '']) => {
  const revisionId = Number.parseInt(revision, 10);
  if (repository === '') return undefined;
  return { ...(revisionId >= 0 && { revisionId }), repository: repository.replace(/^rep:/, ''), ...(hash && { hash }), ...(size !== '' && { size: Number(size) }) };
};

/** The revision the workspace loaded at `path`, as `WorkspaceCopies` remembers it; none for a checkout or no hash. */
export function loadedRevisionOf(item: WorkspaceItem | undefined, path: string): RevisionFile | undefined {
  if (item?.revisionId === undefined || item.hash === undefined) return undefined;
  return { path, revision: { revisionId: item.revisionId, repository: item.repository }, hash: item.hash, size: item.size ?? -1 };
}

/**
 * The records with a Unity organization's server by name. `cm history` prints it by its id
 * (ARCHITECTURE.md "Unity organizations"); the item's `repository`, which every record is of, names it: the
 * workspace's `cm ls` of the item, or the revision the history starts from. Without it the id stays.
 */
export function withServerOf(records: HistoryRecord[], repository: string | undefined): HistoryRecord[] {
  if (repository === undefined) return records;
  const server = repository.slice(repository.indexOf('@') + 1);
  return records.map((record) => (isOrganizationIdServer(record.server) ? { ...record, server } : record));
}

/** A revision `itemRevisionsArgs` found: its changeset, its id, its parent's, and its type (`txt`, `bin`, `dir`). */
export interface FoundRevision {
  changeset: number;
  id: number;
  parent: number;
  type: string;
}

/** One record of `itemRevisionsArgs`. */
export const readFoundRevision: ReadRecord<FoundRevision> = ([changeset, id, parent, type = '']) => ({ changeset: Number(changeset), id: Number(id), parent: Number(parent), type });

/** Combines the history's records with the revisions `itemRevisionsArgs` found, each list newest first. */
export function itemHistoryOf(records: readonly HistoryRecord[], revisions: readonly FoundRevision[], workspaceRevisionId?: number): ItemHistory {
  const revisionsByChangeset = new Map(revisions.map((revision) => [revision.changeset, revision]));
  const newestFirst = <T extends { changesetId: number }>(a: T, b: T): number => b.changesetId - a.changesetId;

  return {
    revisions: records
      .filter((record) => record.isRevision)
      .map((record) => toRevision(record, revisionsByChangeset.get(record.changesetId)))
      .sort(newestFirst),
    pathChanges: records
      .filter((record) => !record.isRevision)
      .map((record): ItemPathChange => ({ changesetId: record.changesetId, owner: record.owner, date: record.date, description: record.branch }))
      .sort(newestFirst),
    ...(workspaceRevisionId !== undefined && { workspaceRevisionId }),
  };
}

function toRevision(record: HistoryRecord, found: FoundRevision | undefined): ItemRevision {
  const revisionId = found?.id ?? -1;
  const repository = record.repository && repositorySpec(record.repository, record.server);
  return {
    revisionId,
    parentRevisionId: found?.parent ?? -1,
    changesetId: record.changesetId,
    branch: record.branch,
    owner: record.owner,
    date: record.date,
    comment: record.comment,
    itemType: ITEM_TYPES[found?.type ?? ''] ?? 'file',
    size: record.size,
    repository,
    idSpec: revisionId >= 0 && repository ? spec.revision({ revisionId, repository }) : `${record.path}#cs:${record.changesetId}`,
  };
}
