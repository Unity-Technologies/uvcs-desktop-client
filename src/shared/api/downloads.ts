/**
 * The revisions a window's pages and views downloaded to read (Find in files, a model's materials), kept while they
 * need them (docs/features/find-in-files.md "What's kept, and for how long").
 */
export interface DownloadsApi {
  /**
   * The calling window's page or view named `scope` no longer needs what it downloaded: a page closed, or Changes of a
   * workspace the window left. What no other page, view or window still holds is deleted. A window closing releases
   * all of its own.
   */
  release(scope: string): Promise<void>;
}
