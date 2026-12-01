import { join, relative } from 'node:path';
import type { TreeWatch, TreeWatchOptions, TreeWatchStart } from './TreeWatch';
import { watchFolder, type FolderWatch, type WatchFolder } from './watchFolder';

/**
 * The macOS and Windows tree watch (`TreeWatch`): one `fs.watch` stream for the whole tree (FSEvents,
 * ReadDirectoryChangesW). When the platform can't watch recursively, only the root and `.plastic`, which still report
 * checkins, switches and the files at the top: partial.
 */
export class NodeRecursiveTreeWatch implements TreeWatch {
  private watches: FolderWatch[] = [];

  constructor(
    private readonly options: TreeWatchOptions,
    private readonly watch: WatchFolder = watchFolder,
  ) {}

  start(): Promise<TreeWatchStart> {
    const { root } = this.options;
    if (this.tryWatch(root, true)) return Promise.resolve({ coverage: 'full', mayHaveMissedEdits: false });
    this.tryWatch(root, false);
    this.tryWatch(join(root, '.plastic'), false);
    return Promise.resolve({ coverage: 'partial', mayHaveMissedEdits: false });
  }

  /** Ignored folders are watched with the rest: the native stream has no way to leave them out. */
  followIgnoreRules(): void {}

  close(): void {
    this.watches.forEach((watch) => watch.close());
    this.watches = [];
  }

  private tryWatch(path: string, recursive: boolean): boolean {
    const { root, listener } = this.options;
    try {
      const watch = this.watch(path, recursive, (event, fileName) => {
        if (fileName === null) return listener.changed({ kind: 'lost' });
        const itemPath = relative(root, join(path, fileName)).replaceAll('\\', '/');
        listener.changed({ kind: 'item', path: itemPath, listingChanged: event === 'rename' });
      });
      watch.onError(() => {
        watch.close();
        listener.broken();
      });
      this.watches.push(watch);
      return true;
    } catch {
      return false;
    }
  }
}
