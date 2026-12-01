import type { NativeEvent, NativeEventsListener, NativeIgnore, NativeProblem, NativeWatcher } from './NativeWatcher';

/** The parts of `@parcel/watcher`'s native binding (its `.node` file) the app uses. */
export interface ParcelBinding {
  subscribe(dir: string, onEvents: ParcelCallback, options: ParcelOptions): Promise<unknown>;
  /** Takes the very callback and options `subscribe` took: Parcel finds the subscription by them. */
  unsubscribe(dir: string, onEvents: ParcelCallback, options: ParcelOptions): Promise<unknown>;
}

type ParcelCallback = (error: Error | null, events: NativeEvent[]) => void;

interface ParcelOptions {
  backend: ParcelBackend;
  ignorePaths: string[];
  ignoreGlobs: string[];
}

type ParcelBackend = 'windows' | 'fs-events';

/**
 * The backend named, never Parcel's default: by default it prefers Watchman wherever Watchman is installed, a
 * different program with its own behavior and its own daemon.
 */
export function parcelBackendOf(platform: NodeJS.Platform): ParcelBackend {
  if (platform === 'win32') return 'windows';
  if (platform === 'darwin') return 'fs-events';
  throw new Error(`The native watcher doesn't watch on ${platform}`);
}

/**
 * What an error Parcel reports means for the subscription. Its Windows backend stops a watch on any error it reports
 * (a buffer overflow: `handleWatcherError` lets the watch go); its FSEvents backend reports events macOS dropped
 * ("File system must be re-scanned") and keeps watching.
 */
export function parcelProblemOf(platform: NodeJS.Platform, error: Error): NativeProblem {
  return { stopped: platform === 'win32', message: error.message };
}

/**
 * A `NativeWatcher` on `@parcel/watcher`'s binding, which it calls directly: the package's own JavaScript only turns
 * glob strings into the expressions `nativeIgnoreOf` already writes. It runs in the watcher process (`watcherProcess`,
 * `WatcherHost`), never in the app's main process.
 */
export class ParcelNativeWatcher implements NativeWatcher {
  constructor(
    private readonly binding: ParcelBinding,
    private readonly platform: NodeJS.Platform,
  ) {}

  async subscribe(root: string, onEvents: NativeEventsListener, ignore: NativeIgnore) {
    const options: ParcelOptions = { backend: parcelBackendOf(this.platform), ignorePaths: ignore.paths, ignoreGlobs: ignore.globs };
    const callback: ParcelCallback = (error, events) => onEvents(error ? parcelProblemOf(this.platform, error) : null, events ?? []);
    await this.binding.subscribe(root, callback, options);
    return { unsubscribe: async () => void (await this.binding.unsubscribe(root, callback, options)) };
  }
}
