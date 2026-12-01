/**
 * The native recursive watch `NativeTreeWatch` runs on (`@parcel/watcher`'s binding, in the watcher process:
 * `UtilityNativeWatcher`). One subscription watches a whole tree; it reports absolute paths, in batches. Tests pass a
 * fake (`fakeNativeWatcher`).
 */
export interface NativeWatcher {
  /** Rejects when the tree can't be watched (the folder is gone, unreadable, or the platform refuses). */
  subscribe(root: string, onEvents: NativeEventsListener, ignore: NativeIgnore): Promise<NativeSubscription>;
}

/** A batch of changes, or a problem with the subscription. */
export type NativeEventsListener = (problem: NativeProblem | null, events: readonly NativeEvent[]) => void;

/**
 * The subscription lost events: it still watches (FSEvents asking for a re-scan), or it `stopped` (Windows stops a
 * watch whose buffer overflowed; the watcher process ended).
 */
export interface NativeProblem {
  stopped: boolean;
  message: string;
}

/** A change as the native watch reports it. A move is a `delete` of the old path and a `create` of the new one. */
export interface NativeEvent {
  type: 'create' | 'update' | 'delete';
  /** Absolute, with the platform's separators, under the root subscribed to. */
  path: string;
}

/** What the native watch leaves out before it looks at anything, so ignored folders cost nothing. */
export interface NativeIgnore {
  /** Absolute paths of folders, ignored with all they hold. */
  paths: string[];
  /** Regular expressions (ECMAScript) matched against whole root-relative paths, with the platform's separators. */
  globs: string[];
}

export interface NativeSubscription {
  unsubscribe(): Promise<void>;
}
