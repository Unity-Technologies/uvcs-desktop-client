import type { NativeEvent, NativeIgnore } from '../NativeWatcher';

/**
 * The messages between the main process (`UtilityNativeWatcher`) and the watcher process (`watcherHost`), which runs
 * the native watch apart so a crash in native code ends that process, never the app. Each subscription has an id the
 * main process chooses.
 */
export type ToWatcherHost = { kind: 'subscribe'; id: number; root: string; ignore: NativeIgnore } | { kind: 'unsubscribe'; id: number };

export type FromWatcherHost =
  | { kind: 'subscribed'; id: number }
  | { kind: 'refused'; id: number; message: string }
  /** A batch of a subscription's changes, or its error (`NativeEventsListener`). */
  | { kind: 'events'; id: number; error: string | null; events: NativeEvent[] };
