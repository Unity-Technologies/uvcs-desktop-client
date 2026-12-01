import { realpathSync } from 'node:fs';
import { ShallowTreeWatch } from '../ShallowTreeWatch';
import type { CreateTreeWatch, TreeWatch, TreeWatchOptions, TreeWatchStart } from '../TreeWatch';
import { nativeIgnoreOf } from './nativeIgnoreOf';
import type { NativeEvent, NativeSubscription, NativeWatcher } from './NativeWatcher';
import { treeChangeOf } from './treeChangeOf';

/** After the native watch stops or loses events, it is subscribed again this long after, once the burst is over. */
export const RESTART_DELAY_MS = 800;
/** At most this many restarts in `RESTART_WINDOW_MS`: a watch that keeps failing stops for good, and says so. */
export const MAX_RESTARTS = 5;
export const RESTART_WINDOW_MS = 10 * 60_000;

export interface NativeTreeWatchDependencies {
  /** The workspace folder as the platform reports it: macOS's FSEvents names `/private/var` for `/var`. */
  realPath?: (path: string) => string;
  /** Milliseconds, for the restart budget. */
  now?: () => number;
  /** Watches what it can where the native watch can't start. */
  createFallback?: CreateTreeWatch;
}

/**
 * The Windows and macOS tree watch (`TreeWatch`): one native recursive watch (`@parcel/watcher`:
 * ReadDirectoryChangesW, FSEvents) that never holds what it reports open. Node's own `fs.watch` looks up each reported
 * path's long name on Windows, briefly opening every folder on it, which made other programs' renames fail
 * (docs/architecture/main-process.md "Watching a workspace"). Ignored folders are left out natively (`nativeIgnoreOf`).
 * When the native watch loses events or stops (a buffer overflow, the watcher process ending), everything may have
 * changed (`lost`) and it subscribes again, within a budget; when the workspace folder goes, or the budget runs out, it
 * stops for good (`broken`). Where it can't start, the fallback watches the top folder and `.plastic`
 * (`ShallowTreeWatch`).
 */
export class NativeTreeWatch implements TreeWatch {
  private readonly realPath: (path: string) => string;
  private readonly now: () => number;
  private readonly createFallback: CreateTreeWatch;
  private root = '';
  private subscription: NativeSubscription | null = null;
  /** The subscription in place; an error from an older one (replaced for new ignore rules) means nothing. */
  private generation = 0;
  private nextGeneration = 1;
  private fallback: TreeWatch | null = null;
  private restartTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly restartTimes: number[] = [];
  private stopped = false;

  constructor(
    private readonly options: TreeWatchOptions,
    private readonly platform: NodeJS.Platform,
    private readonly native: NativeWatcher,
    { realPath = realpathSync.native, now = Date.now, createFallback = (fallbackOptions) => new ShallowTreeWatch(fallbackOptions) }: NativeTreeWatchDependencies = {},
  ) {
    this.realPath = realPath;
    this.now = now;
    this.createFallback = createFallback;
  }

  async start(): Promise<TreeWatchStart> {
    this.root = this.realRootOf(this.options.root);
    if (await this.subscribe()) return { coverage: 'full', mayHaveMissedEdits: false };
    if (this.stopped) return { coverage: 'partial', mayHaveMissedEdits: false };
    this.fallback = this.createFallback(this.options);
    return { ...(await this.fallback.start()), coverage: 'partial' };
  }

  /** Subscribes again with the new rules, then lets the old subscription go: no change goes unseen in between. */
  followIgnoreRules(): void {
    if (this.subscription && !this.restartTimer) void this.subscribe();
  }

  close(): void {
    this.stopped = true;
    if (this.restartTimer) clearTimeout(this.restartTimer);
    this.restartTimer = null;
    this.dropSubscription();
    this.fallback?.close();
  }

  /** Whether the native watch now watches the tree with the current rules. */
  private async subscribe(): Promise<boolean> {
    const generation = this.nextGeneration++;
    let subscription: NativeSubscription;
    try {
      const ignore = nativeIgnoreOf(this.options.ignoreRules(), this.root);
      subscription = await this.native.subscribe(this.root, (error, events) => this.onEvents(generation, error, events), ignore);
    } catch {
      return false;
    }
    if (this.stopped) {
      void subscription.unsubscribe().catch(() => {});
      return false;
    }
    this.dropSubscription();
    this.subscription = subscription;
    this.generation = generation;
    return true;
  }

  private onEvents(generation: number, error: Error | null, events: readonly NativeEvent[]): void {
    if (this.stopped) return;
    for (const event of events) {
      const change = treeChangeOf(event, this.root, this.platform);
      if (change === 'rootGone') return this.stopForGood();
      if (change) this.options.listener.changed(change);
    }
    if (error && generation === this.generation) this.restart();
  }

  /** The watch lost events or stopped: everything may have changed, and it subscribes again once the burst is over. */
  private restart(): void {
    this.options.listener.changed({ kind: 'lost' });
    this.dropSubscription();
    if (this.restartTimer) return;
    if (!this.withinRestartBudget()) return this.stopForGood();
    this.restartTimer = setTimeout(() => void this.resubscribe(), RESTART_DELAY_MS);
  }

  private async resubscribe(): Promise<void> {
    this.restartTimer = null;
    if (this.stopped) return;
    // What changed while nothing watched went unseen.
    if (await this.subscribe()) this.options.listener.changed({ kind: 'lost' });
    else if (!this.stopped) this.restart();
  }

  /** Counts this restart if fewer than `MAX_RESTARTS` happened in the last `RESTART_WINDOW_MS`. */
  private withinRestartBudget(): boolean {
    const now = this.now();
    while (this.restartTimes.length > 0 && now - this.restartTimes[0] >= RESTART_WINDOW_MS) this.restartTimes.shift();
    if (this.restartTimes.length >= MAX_RESTARTS) return false;
    this.restartTimes.push(now);
    return true;
  }

  private stopForGood(): void {
    this.stopped = true;
    this.dropSubscription();
    this.options.listener.broken();
  }

  private dropSubscription(): void {
    const subscription = this.subscription;
    this.subscription = null;
    // A watch the platform already stopped (a Windows overflow) may refuse to be let go: it's gone either way.
    void subscription?.unsubscribe().catch(() => {});
  }

  /** As the platform reports it, or as given when it can't be resolved (the folder is gone: subscribing will say so). */
  private realRootOf(root: string): string {
    try {
      return this.realPath(root);
    } catch {
      return root;
    }
  }
}
