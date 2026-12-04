import { FolderTreeWatch } from './FolderTreeWatch';
import type { NativeWatcher } from './native/NativeWatcher';
import { NativeTreeWatch } from './native/NativeTreeWatch';
import type { CreateTreeWatch } from './TreeWatch';

/**
 * The one place that knows how each platform watches a workspace's tree (`TreeWatch`): one native recursive watch on
 * Windows and macOS (`NativeTreeWatch`, on `native`), one inotify watch per folder on Linux (`FolderTreeWatch`).
 */
export function treeWatchOf(platform: NodeJS.Platform, native: NativeWatcher, log: (text: string) => void): CreateTreeWatch {
  if (platform === 'darwin' || platform === 'win32') return (options) => new NativeTreeWatch(options, platform, native, { log });
  return (options) => new FolderTreeWatch(options);
}
