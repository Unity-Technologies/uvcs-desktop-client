import type { FindInFilesApi } from '@shared/api/findInFiles';
import { findInFiles, type FindInFilesRun } from '../findInFiles/findInFiles';
import { RemovedRevisions } from '../findInFiles/removedRevisions';
import { currentCaller } from '../ipc/caller';
import { sendEventsToCaller } from '../ipc/sendEvent';
import type { ServiceContext } from './ServiceContext';

/** `readsPerBatch`: `READS_PER_BATCH`, a few in a test, which then crosses batches with a few downloads. */
export function createFindInFilesService(
  {
    cm,
    revisionDownloads,
    workspaceCopies,
    windowDownloads,
    lineMatcher,
  }: Pick<ServiceContext, 'cm' | 'revisionDownloads' | 'workspaceCopies' | 'windowDownloads' | 'lineMatcher'>,
  { readsPerBatch }: Pick<FindInFilesRun, 'readsPerBatch'> = {},
): FindInFilesApi {
  const removed = new RemovedRevisions(cm, (workspacePath) => workspaceCopies.generationOf(workspacePath));
  const readers = { downloads: revisionDownloads, copies: workspaceCopies, removed };
  /** The searches running, by id: stopped by `stop`, or as their window goes. */
  const searches = new Map<string, AbortController>();

  return {
    async find(place, request, searchId, scope) {
      const stop = new AbortController();
      // The window is named now: what a search sends may come in another call's async context (a shared download).
      const sendToCaller = sendEventsToCaller();
      const caller = currentCaller();
      const stopWithWindow = (): void => stop.abort();
      caller?.once('destroyed', stopWithWindow);
      searches.set(searchId, stop);
      try {
        return await findInFiles(place, request, readers, {
          holder: windowDownloads.holderOf(scope),
          matcher: lineMatcher,
          maxKeptBytes: revisionDownloads.maxKeptBytes,
          readsPerBatch,
          signal: stop.signal,
          onFound: (found, progress) => sendToCaller('filesFound', { searchId, found, progress }),
        });
      } finally {
        searches.delete(searchId);
        caller?.off('destroyed', stopWithWindow);
      }
    },
    stop: async (searchId) => searches.get(searchId)?.abort(),
  };
}
