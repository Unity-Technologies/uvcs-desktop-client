import type { NativeEvent, NativeIgnore, NativeProblem } from '../NativeWatcher';

/**
 * The messages between the main process (`UtilityNativeWatcher`) and the watcher process (`watcherProcess`), which runs
 * the native watch apart so a crash in native code ends that process, never the app. Each subscription has an id the
 * main process chooses.
 */
export type ToWatcherHost = { kind: 'subscribe'; id: number; root: string; ignore: NativeIgnore } | { kind: 'unsubscribe'; id: number };

export type FromWatcherHost =
  | { kind: 'subscribed'; id: number }
  | { kind: 'refused'; id: number; message: string }
  /** A batch of a subscription's changes, or its problem (`NativeEventsListener`). */
  | { kind: 'events'; id: number; problem: NativeProblem | null; events: NativeEvent[] };
