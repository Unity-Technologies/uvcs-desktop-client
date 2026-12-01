import type { WatchCoverage } from '@shared/api/workspaces';
import type { IgnoreRules } from './ignoreRules';

/**
 * A watch of a workspace's folder tree: what changed on disk under it, as workspace-relative paths, whatever the
 * platform watches with. `WorkspaceWatcher` makes sense of the changes; how each platform sees them stays in its
 * implementation, chosen by `treeWatchOf`:
 * - Windows and macOS: `NativeTreeWatch`, one native recursive watch (`@parcel/watcher`).
 * - Linux: `FolderTreeWatch`, one inotify watch per folder.
 *
 * Every implementation is polite to the files it watches: a workspace is a developer's working folder, where tests,
 * builds and IDEs create, rename and delete folders all the time. Watching never keeps another program from renaming
 * or deleting what changed (docs/architecture/main-process.md "Watching a workspace").
 */
export interface TreeWatch {
  /** Watches the tree; answers once watching, with how much it sees. */
  start(): Promise<TreeWatchStart>;
  /** The ignore rules changed (ignore.conf was edited): stops watching what they ignore now, watches what they no longer do. */
  followIgnoreRules(): void;
  close(): void;
}

export interface TreeWatchStart {
  /** `partial`: some folders go unwatched from the start, so edits there go unseen. */
  coverage: WatchCoverage;
  /** It took a while to start, folder by folder: a file edited meanwhile may have gone unseen. */
  mayHaveMissedEdits: boolean;
}

/**
 * One thing a tree watch saw.
 * - `item`: the item at `path` (workspace-relative, `/`-separated) changed: its contents, or, with `listingChanged`, its
 *   existence (added, deleted, moved: the listing of the folder holding it changed).
 * - `lost`: the platform lost track of what changed (a burst overflowed what it keeps): anything may have changed.
 */
export type TreeChange = { kind: 'item'; path: string; listingChanged: boolean } | { kind: 'lost' };

export interface TreeWatchListener {
  changed(change: TreeChange): void;
  /** Once started, the watch stopped seeing part of the tree for good; told again each time another part goes. */
  broken(): void;
}

export interface TreeWatchOptions {
  /** The workspace's folder, absolute. */
  root: string;
  /** The rules ignore.conf holds now: ignored folders aren't watched where the platform allows it. */
  ignoreRules: () => IgnoreRules;
  listener: TreeWatchListener;
}

export type CreateTreeWatch = (options: TreeWatchOptions) => TreeWatch;
