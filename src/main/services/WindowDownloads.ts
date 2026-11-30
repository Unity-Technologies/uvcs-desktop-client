// What a window's pages and views downloaded to read, held for each by the scope the window names it with
// (docs/features/find-in-files.md "What's kept, and for how long"): released when the window says the page or view no
// longer needs it (`api.downloads.release`), and all at once as the window goes.

import { currentCaller } from '../ipc/caller';
import { ofScope, ofWindow, type WindowHolder } from '../unity/DownloadClaims';
import type { RevisionDownloads } from '../unity/RevisionDownloads';

/** A call from no window (the main process's own, a test): web contents are numbered from 1. */
const NO_WINDOW = 0;

export class WindowDownloads {
  /** The windows whose going is listened to, each once. */
  private readonly watched = new Set<number>();

  constructor(private readonly downloads: Pick<RevisionDownloads, 'release'>) {}

  /** The calling window's holder of what its page or view `scope` reads; released with the rest as the window goes. */
  holderOf(scope: string): WindowHolder {
    const caller = currentCaller();
    if (caller && !this.watched.has(caller.id)) {
      const windowId = caller.id;
      this.watched.add(windowId);
      caller.once('destroyed', () => {
        this.watched.delete(windowId);
        void this.downloads.release(ofWindow(windowId));
      });
    }
    return { kind: 'window', windowId: caller?.id ?? NO_WINDOW, scope };
  }

  /** The calling window's page or view `scope` no longer needs what it read. */
  release(scope: string): Promise<void> {
    return this.downloads.release(ofScope(currentCaller()?.id ?? NO_WINDOW, scope));
  }
}
