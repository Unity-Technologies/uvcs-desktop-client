import type { DiffEntry } from '@shared/domain/diff';
import type { Place } from '@shared/domain/place';
import type { WorkspaceCopies } from '../files/WorkspaceCopies';
import type { DownloadHolder } from '../unity/DownloadClaims';
import type { RevisionDownloads } from '../unity/RevisionDownloads';
import { searchPlan, type SearchedRevision } from './searchPlan';
import type { VersionsSearch } from './versionsSearch';

export interface DiffSearchReaders {
  downloads: Pick<RevisionDownloads, 'readFrom'>;
  copies: Pick<WorkspaceCopies, 'learnHeld'>;
}

/**
 * A search of a diff's files (`searchPlan`): every revision read from the workspace's disk where it holds it unchanged,
 * else from what this session downloaded, else downloaded with its batch in one `cm cat` (`RevisionDownloads`). Which
 * revision the workspace holds at every path read is asked first, in one `cm ls` (`learnHeld`). What it downloads is
 * kept while `holder` (its page) holds it.
 */
export function diffSearch(place: Place, entries: readonly DiffEntry[], fileTypes: readonly string[], { downloads, copies }: DiffSearchReaders, holder: DownloadHolder): VersionsSearch<SearchedRevision> {
  const plan = searchPlan(entries, fileTypes);
  /** The revisions the workspace's disk served: they count for nothing against what the downloads keep. */
  const fromDisk = new Set<SearchedRevision>();
  return {
    plan,
    prepare: async () => {
      if (place.kind === 'workspace') await copies.learnHeld(place.workspacePath, plan.map((read) => read.diskPath));
    },
    isDownloaded: (read) => !fromDisk.has(read),
    readBatch: (batch) =>
      batch.map((read) =>
        downloads.readFrom(place, { path: read.diskPath, revision: read.revision, hash: null, size: -1 }, holder).then(
          ({ bytes, fromDisk: served }) => (served && fromDisk.add(read), bytes),
          () => 'unreadable' as const,
        ),
      ),
  };
}
