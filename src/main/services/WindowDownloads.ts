// What a window's pages and views downloaded to read, held for each by the scope the window names it with
// (docs/features/find-in-files.md "What's kept, and for how long"): released when the window says the page or view no
// longer needs it (`api.downloads.release`), and all at once as the window goes or loads its page again. Whether a
// holder may still claim is decided as it claims (`DownloadClaims`), so work asked before the end keeps nothing after.

import type { WebContents } from 'electron';
import { currentCaller } from '../ipc/caller';
import type { WindowHolder } from '../unity/DownloadClaims';
import type { RevisionDownloads } from '../unity/RevisionDownloads';

/** A call from no window (the main process's own, a test): web contents are numbered from 1. */
const NO_WINDOW = 0;

export class WindowDownloads {
  /** Each window watched, with how many times its page loaded again (Reload): the generation its holders carry. */
  private readonly generations = new Map<number, number>();

  constructor(private readonly downloads: Pick<RevisionDownloads, 'endScope' | 'startGeneration' | 'closeWindow'>) {}

  /** The calling window's holder of what its page or view `scope` reads; released with the rest as the window goes. */
  holderOf(scope: string): WindowHolder {
    const windowId = this.callerWatched();
    return { kind: 'window', windowId, generation: this.generations.get(windowId) ?? 0, scope };
  }

  /** The calling window's page or view `scope` no longer needs what it read, nor what it reads from now on. */
  release(scope: string): Promise<void> {
    const windowId = this.callerWatched();
    return this.downloads.endScope(windowId, this.generations.get(windowId) ?? 0, scope);
  }

  /** The calling window's id, its going (or its page loading again) listened to the first time it asks. */
  private callerWatched(): number {
    const caller = currentCaller();
    if (!caller) return NO_WINDOW;
    if (!this.generations.has(caller.id)) this.watch(caller);
    return caller.id;
  }

  /**
   * Lets go of everything a window held as it closes, and once its page loaded again or left (Reload: `did-navigate`,
   * the main frame's navigation to another document, done), which starts its pages and scopes anew as the next
   * generation. Not as it starts (`did-start-navigation`): the page may cancel it (unsaved edits asked about) and stay,
   * its holders then unable to claim. What the page asks for between the start and the end is let go of at the end.
   */
  private watch(window: WebContents): void {
    const windowId = window.id;
    this.generations.set(windowId, 0);
    window.once('destroyed', () => {
      this.generations.delete(windowId);
      void this.downloads.closeWindow(windowId);
    });
    window.on('did-navigate', () => {
      const generation = (this.generations.get(windowId) ?? 0) + 1;
      this.generations.set(windowId, generation);
      void this.downloads.startGeneration(windowId, generation);
    });
  }
}
