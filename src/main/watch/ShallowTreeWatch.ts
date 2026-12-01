import { join } from 'node:path';
import type { TreeWatch, TreeWatchOptions, TreeWatchStart } from './TreeWatch';
import { watchFolder, type FolderWatch, type WatchFolder } from './watchFolder';

/**
 * The tree watch of last resort, where the platform's own can't start (`NativeTreeWatch`): only the workspace's top
 * folder and `.plastic`, one plain watch each. It still sees checkins, switches and updates by any tool, and edits at
 * the top; edits deeper go unseen, so it's partial and the windows refresh on focus. A plain watch on Windows looks up
 * the long name of what it reports (libuv), which opens the top folder only: never a folder a program could be renaming.
 */
export class ShallowTreeWatch implements TreeWatch {
  private watches: FolderWatch[] = [];

  constructor(
    private readonly options: TreeWatchOptions,
    private readonly watch: WatchFolder = watchFolder,
  ) {}

  start(): Promise<TreeWatchStart> {
    const { root } = this.options;
    this.tryWatch(root, '');
    this.tryWatch(join(root, '.plastic'), '.plastic');
    return Promise.resolve({ coverage: 'partial', mayHaveMissedEdits: false });
  }

  /** Nothing to follow: neither folder can be ignored. */
  followIgnoreRules(): void {}

  close(): void {
    this.watches.forEach((watch) => watch.close());
    this.watches = [];
  }

  /** Watches `folder`, whose items are reported under `relativeFolder` (`''`: the top). */
  private tryWatch(folder: string, relativeFolder: string): void {
    const { listener } = this.options;
    try {
      const watch = this.watch(folder, false, (event, name) => {
        if (name === null) return listener.changed({ kind: 'lost' });
        const path = relativeFolder ? `${relativeFolder}/${name}` : name;
        listener.changed({ kind: 'item', path, listingChanged: event === 'rename' });
      });
      watch.onError(() => {
        watch.close();
        listener.broken();
      });
      this.watches.push(watch);
    } catch {
      // Not even this folder can be watched: the windows refresh on focus.
    }
  }
}
