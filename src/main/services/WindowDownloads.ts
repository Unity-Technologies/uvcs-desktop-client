// What a window's pages and views downloaded to read, held for each by the scope the window names it with
// (docs/features/find-in-files.md "What's kept, and for how long"): released when the window says the page or view no
// longer needs it (`api.downloads.release`), and all at once as the window goes or loads its page again.

import type { WebContents } from 'electron';
import { currentCaller } from '../ipc/caller';
import { ofScope, ofWindow, type WindowHolder } from '../unity/DownloadClaims';
import type { RevisionDownloads } from '../unity/RevisionDownloads';

/** A call from no window (the main process's own, a test): web contents are numbered from 1. */
const NO_WINDOW = 0;

export class WindowDownloads {
  /** The windows whose going is listened to, each once. */
  private readonly watched = new Set<number>();
  /**
   * The scopes each window released, never named again (a page's is its own: `pageDownloadsScope`): what a page asked
   * for before it closed and reads after (a batch, a texture queued) is read, never kept.
   */
  private readonly released = new Map<number, Set<string>>();

  constructor(private readonly downloads: Pick<RevisionDownloads, 'release'>) {}

  /** The calling window's holder of what its page or view `scope` reads; released with the rest as the window goes. */
  holderOf(scope: string): WindowHolder {
    const windowId = this.callerWatched();
    const released = this.released.get(windowId)?.has(scope) === true;
    return { kind: 'window', windowId, scope, ...(released && { released }) };
  }

  /** The calling window's page or view `scope` no longer needs what it read, nor what it reads from now on. */
  release(scope: string): Promise<void> {
    const windowId = this.callerWatched();
    this.released.set(windowId, (this.released.get(windowId) ?? new Set<string>()).add(scope));
    return this.downloads.release(ofScope(windowId, scope));
  }

  /** The calling window's id, its going (or its page loading again) listened to the first time it asks. */
  private callerWatched(): number {
    const caller = currentCaller();
    if (!caller) return NO_WINDOW;
    if (!this.watched.has(caller.id)) this.watch(caller);
    return caller.id;
  }

  /**
   * Lets go of everything a window held as it closes, and as its page loads again or leaves (a main frame's navigation
   * to another document: Reload), which starts its pages and scopes anew.
   */
  private watch(window: WebContents): void {
    const windowId = window.id;
    this.watched.add(windowId);
    const letGo = (): void => {
      this.released.delete(windowId);
      void this.downloads.release(ofWindow(windowId));
    };
    window.once('destroyed', () => {
      this.watched.delete(windowId);
      letGo();
    });
    window.on('did-start-navigation', (details) => {
      if (details.isMainFrame && !details.isSameDocument) letGo();
    });
  }
}
