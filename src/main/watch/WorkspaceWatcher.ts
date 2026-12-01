import type { WatchCoverage } from '@shared/api/workspaces';
import type { WorkspaceChange } from '@shared/domain/workspaceChange';
import { isSameOrInside } from '../files/pathContainment';
import { ChangeBatcher } from './ChangeBatcher';
import { changedFolder } from './changedFolder';
import { ANY_FILE_EDIT, classifyChange, isChangelistFile, workspaceChangeOf } from './classifyChange';
import { NO_IGNORE_RULES, readIgnoreRules, type IgnoreRules } from './ignoreRules';
import { OwnWrites } from './OwnWrites';
import type { CreateTreeWatch, TreeChange, TreeWatch } from './TreeWatch';
import { treeWatchOf } from './treeWatchOf';

const QUIET_MS = 300;
const MAX_WAIT_MS = 2000;

/**
 * Watches a workspace and reports what changed, in coalesced batches: file edits (pending changes) apart
 * from `.plastic` state rewrites (checkin, update, switch... by any tool). Changes caused by the app's own writes
 * are dropped, because the app refreshes its views after them anyway. A watch that breaks once started (the platform
 * gave up on it, Linux ran out of watches) is told once (`onBroken`), if it saw every change until then. How the
 * platform watches the tree is the `TreeWatch`'s business, never this class's.
 */
export class WorkspaceWatcher {
  private readonly tree: TreeWatch;
  private ignoreRules: IgnoreRules = NO_IGNORE_RULES;
  private readonly ownWrites = new OwnWrites();
  private readonly ownChangelistWrites = new OwnWrites();
  private stopped = false;
  /** Seeing only part of the changes: from the start (the answer of `start()` says so), or since a watch broke. */
  private partial = false;
  private readonly batcher: ChangeBatcher;

  constructor(
    readonly workspacePath: string,
    private readonly onChanged: (change: WorkspaceChange) => void,
    private readonly onBroken: () => void,
    private readonly platform: NodeJS.Platform = process.platform,
    createTreeWatch: CreateTreeWatch = treeWatchOf(platform),
  ) {
    this.batcher = new ChangeBatcher((change) => this.report(change), QUIET_MS, MAX_WAIT_MS);
    this.tree = createTreeWatch({
      root: workspacePath,
      ignoreRules: () => this.ignoreRules,
      listener: { changed: (change) => this.onTreeChange(change), broken: () => this.tellBroken() },
    });
  }

  /** Answers once watching (on Linux, once every folder has its watch), with how much it sees. */
  async start(): Promise<WatchCoverage> {
    // Read before the tree is watched: a watch that leaves ignored folders out needs them from the start.
    this.loadIgnoreRules();
    const { coverage, mayHaveMissedEdits } = await this.tree.start();
    // Only ever set, as a guard: no watch can break before start answers today (`broken` comes only once a watch
    // has started, and only microtasks run between that and this line), but a watch told broken must stay so.
    if (coverage === 'partial') this.partial = true;
    // A file edited in a folder whose watch wasn't there yet went unseen: the windows (and what keeps something of the
    // files) read everything again once, as they take the workspace as fully watched from now on.
    else if (mayHaveMissedEdits) this.report(ANY_FILE_EDIT);
    return coverage;
  }

  /** Whether a command run in `cwd` works on this workspace (`C:\Work` and `c:\work` are one folder on Windows). */
  covers(cwd: string): boolean {
    return isSameOrInside(this.workspacePath, cwd, this.platform);
  }

  /** Ignores changes until `write` settles; with `changelists`, only the rewrites of the changelist files. */
  ignoreOwnWrite(write: Promise<unknown>, only?: 'changelists'): void {
    if (only === 'changelists') {
      this.ownChangelistWrites.track(write);
      return;
    }
    this.ownWrites.track(write);
    this.batcher.cancel();
  }

  stop(): void {
    this.stopped = true;
    this.tree.close();
    this.batcher.cancel();
  }

  private report(change: WorkspaceChange): void {
    if (!this.stopped) this.onChanged(change);
  }

  /** A watch broke: told once, when the watcher goes from seeing every change to seeing part of them. */
  private tellBroken(): void {
    if (this.partial || this.stopped) return;
    this.partial = true;
    this.onBroken();
  }

  private onTreeChange(change: TreeChange): void {
    if (this.stopped) return;
    const path = change.kind === 'item' ? change.path : undefined;
    if (path === 'ignore.conf') {
      this.loadIgnoreRules();
      this.tree.followIgnoreRules();
    }
    const kind = classifyChange(path, this.ignoreRules);
    if (!kind || this.causedByOwnWrite(path)) return;
    const listingChanged = change.kind === 'item' && change.listingChanged;
    this.batcher.add(workspaceChangeOf(kind, listingChanged, changedFolder(path, this.platform)));
  }

  private causedByOwnWrite(relativePath: string | undefined): boolean {
    return this.ownWrites.active() || (isChangelistFile(relativePath) && this.ownChangelistWrites.active());
  }

  private loadIgnoreRules(): void {
    this.ignoreRules = readIgnoreRules(this.workspacePath);
  }
}
