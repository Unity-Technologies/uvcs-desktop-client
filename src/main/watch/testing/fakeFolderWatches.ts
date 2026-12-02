import type { WatchFolder } from '../watchFolder';

interface FakeWatch {
  onEvent: (event: string, fileName: string | null) => void;
  onError?: () => void;
}

/**
 * A `WatchFolder` whose watches fire when the test says, as the platform would: `emit(folder, 'change', 'a.txt')`.
 * Folders listed in `unwatchable` can't be watched.
 */
export function fakeFolderWatches(unwatchable: string[] = []) {
  const watches = new Map<string, FakeWatch>();

  const watch: WatchFolder = (path, onEvent) => {
    if (unwatchable.includes(path)) {
      throw Object.assign(new Error(`ENOSPC: System limit for number of file watchers reached, watch '${path}'`), { code: 'ENOSPC' });
    }
    const entry: FakeWatch = { onEvent };
    watches.set(path, entry);
    return {
      close: () => void (watches.get(path) === entry && watches.delete(path)),
      onError: (listener) => void (entry.onError = listener),
    };
  };

  const watchOf = (path: string): FakeWatch => {
    const entry = watches.get(path);
    if (!entry) throw new Error(`Nothing watches ${path}`);
    return entry;
  };

  return {
    watch,
    /** The folders watched now. */
    watched: (): string[] => [...watches.keys()],
    /** The watch on `folder` reports `event` for `fileName` (relative to it; null: the platform didn't say). */
    emit: (folder: string, event: 'rename' | 'change', fileName: string | null): void => watchOf(folder).onEvent(event, fileName),
    /** The watch on `folder` breaks. */
    break: (folder: string): void => watchOf(folder).onError?.(),
  };
}
