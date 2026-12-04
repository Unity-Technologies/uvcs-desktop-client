import { readFile, stat } from 'node:fs/promises';
import type { PendingChange } from '@shared/domain/pendingChanges';
import type { Place } from '@shared/domain/place';
import { workspaceOf } from '../cm/cmPlace';
import type { RemovedRevision } from '../cm/removedItemSpec';
import type { LoadedRevision } from '../cm/workspaceListing';
import { MAX_TEXT_BYTES } from '../files/fileContent';
import type { WorkspaceCopies } from '../files/WorkspaceCopies';
import { workspaceFileOf } from '../files/workspacePaths';
import { pendingChangeHolder, type WindowHolder } from '../unity/DownloadClaims';
import type { RevisionDownloads } from '../unity/RevisionDownloads';
import { pendingChangesSearchPlan, type PendingSearchedVersion } from './pendingChangesSearchPlan';
import type { RemovedRevisions } from './removedRevisions';
import type { VersionBytes, VersionsSearch } from './versionsSearch';

export interface PendingChangesSearchReaders {
  downloads: Pick<RevisionDownloads, 'read' | 'readSpec'>;
  copies: Pick<WorkspaceCopies, 'loadedRevisions'>;
  removed: Pick<RemovedRevisions, 'revisionsAt'>;
}

/**
 * A search of the workspace's pending changes (`pendingChangesSearchPlan`). The version after is read from the disk,
 * with no command, as it is when its batch comes: a file written meanwhile is searched as it was then, never again.
 * The version before is the revision the workspace loaded: which one is asked first, for every file at once, in one
 * `cm ls` (`loadedRevisions`), and one `cm fileinfo` for files removed with `cm rm` (`revisionsAt`); each is then read
 * from this session's downloads or downloaded with its batch in one `cm cat` (`RevisionDownloads`, the removed ones'
 * by their spec: `readSpec`). A binary revision, or one past what is diffed, is passed over and never downloaded: not
 * counted as unread, as the diff shows it binary (`SearchedVersion.textUnknown`).
 * What it downloads is held for each change (`pendingChangeHolder`), until the change is no longer pending or Changes
 * (`holder`) lets go.
 */
export function pendingChangesSearch(
  place: Place,
  changes: readonly PendingChange[],
  fileTypes: readonly string[],
  readers: PendingChangesSearchReaders,
  holder: WindowHolder,
  /** Asked by a pause in typing: what `cm ls` failed to list before isn't asked again. */
  onPause = false,
): VersionsSearch<PendingSearchedVersion> {
  const workspacePath = workspaceOf(place, 'Searching the pending changes');
  const plan = pendingChangesSearchPlan(changes, fileTypes);
  let loaded = new Map<string, LoadedRevision>();
  let removed = new Map<string, RemovedRevision>();

  const readOne = ({ path, read }: PendingSearchedVersion): Promise<VersionBytes> => {
    if (read.kind === 'disk') return readWorkspaceFile(workspacePath, path);
    if (read.kind === 'removed') {
      const revision = removed.get(path);
      if (!revision) return Promise.resolve('unreadable');
      return revision.text ? readers.downloads.readSpec(place, { ...revision, path }, pendingChangeHolder(holder, workspacePath, path)).catch(() => 'unreadable' as const) : Promise.resolve('notText');
    }
    const revision = loaded.get(read.treePath);
    if (!revision) return Promise.resolve('unreadable');
    if (!revision.text || revision.file.size > MAX_TEXT_BYTES) return Promise.resolve('notText');
    return readers.downloads.read(place, revision.file, pendingChangeHolder(holder, workspacePath, path)).catch(() => 'unreadable' as const);
  };

  return {
    plan,
    prepare: async () => {
      const treePaths = plan.flatMap(({ read }) => (read.kind === 'loaded' ? [read.treePath] : []));
      const removedPaths = plan.flatMap(({ path, read }) => (read.kind === 'removed' ? [path] : []));
      [loaded, removed] = await Promise.all([readers.copies.loadedRevisions(workspacePath, treePaths, { retryFailed: !onPause }), readers.removed.revisionsAt(workspacePath, removedPaths)]);
    },
    readBatch: (batch) => batch.map(readOne),
    isDownloaded: ({ read }) => read.kind !== 'disk',
  };
}

/**
 * A file of the workspace as it is on disk now: `notText` past what is diffed, never read whole for it (a Unity
 * project's textures and models), and `unreadable` where it's gone.
 */
async function readWorkspaceFile(workspacePath: string, path: string): Promise<VersionBytes> {
  try {
    const absolutePath = workspaceFileOf(workspacePath, path);
    const stats = await stat(absolutePath);
    if (!stats.isFile()) return 'unreadable';
    if (stats.size > MAX_TEXT_BYTES) return 'notText';
    return await readFile(absolutePath);
  } catch {
    return 'unreadable';
  }
}
