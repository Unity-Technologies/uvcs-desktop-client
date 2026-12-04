import type { FindInFilesOutcome, FindInFilesRequest } from '../domain/findInFiles';
import type { Place } from '../domain/place';

export interface FindInFilesApi {
  /**
   * Searches the text of a diff's files, or of the workspace's pending changes (docs/features/find-in-files.md). What
   * it finds comes as `filesFound` events with `searchId`, batch by batch, as the files are read; it resolves once it
   * ends or is stopped, with how it ended. A file it can't read is counted, never a failure. What it downloads is kept
   * for the window's page or view named `scope` (`DownloadsApi.release`), for its next searches.
   */
  find(place: Place, request: FindInFilesRequest, searchId: string, scope: string): Promise<FindInFilesOutcome>;
  /** Stops a search of `find`: the person stopped it, started another, or left the files it searched. */
  stop(searchId: string): Promise<void>;
}
