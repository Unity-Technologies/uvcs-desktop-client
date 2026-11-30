// Who needs each of the session's downloads kept (`RevisionDownloads`; docs/features/find-in-files.md "What's kept, and
// for how long"). Each user of a download holds a claim on it: a page's Find in files, the pending changes Changes
// searched, a model's diff. A download is deleted when its last claim goes, so two users
// sharing a revision never delete each other's file. Only the decisions: the files are `RevisionDownloads`'.

/**
 * A user of downloads. A window's names what one of its pages or views reads (`scope`, the window's own name for it:
 * `api.downloads.release`): a page's Find in files, the model its diff shows. Each change of a workspace's pending
 * changes holds its own, as the change it is the past of goes on its own (checked in, undone). `generation` is how
 * many times the window's page loaded again (Reload) before the holder was made: one of an older one is gone.
 */
export type DownloadHolder =
  | { kind: 'window'; windowId: number; generation: number; scope: string }
  | { kind: 'pendingChange'; windowId: number; generation: number; scope: string; workspacePath: string; path: string };

/** What a window's page or view holds, under its scope. */
export type WindowHolder = Extract<DownloadHolder, { kind: 'window' }>;

/**
 * The claims on the downloads, by their keys (`RevisionDownloads`' key of a revision). It decides which downloads no
 * one needs any more; deleting them is its owner's.
 */
export class DownloadClaims {
  private readonly holders = new Map<string, { holder: DownloadHolder; keys: Set<string> }>();
  private readonly holdersOfKey = new Map<string, Set<string>>();
  /**
   * Each window's life as far as downloads go: its page's generation, the scopes it ended in it (a page's is never
   * named again, so they're kept until the generation ends), and whether it closed. What a holder of an ended scope,
   * an older generation or a closed window claims is never kept: work asked before the end and landing after it.
   * It grows only within a window's life, on purpose: a generation's ended scopes go with it, a closed window keeps
   * a few fields so its late claims stay refused.
   */
  private readonly windows = new Map<number, { generation: number; ended: Set<string>; closed: boolean }>();

  /**
   * `holder` needs `key` kept. A pending change needs one revision, the one its workspace loaded: claiming another lets
   * go of the one it held (an update or a switch loaded another). A holder that ended already (its scope, its
   * window's generation, its window: `isLive`) claims nothing, decided now, whenever the holder was made. Returns the
   * keys no one holds any more.
   */
  claim(holder: DownloadHolder, key: string): string[] {
    if (!this.isLive(holder)) return [];
    const id = holderId(holder);
    const held = this.holders.get(id) ?? { holder, keys: new Set<string>() };
    this.holders.set(id, held);
    const letGo = holder.kind === 'pendingChange' ? [...held.keys].filter((one) => one !== key) : [];
    held.keys.add(key);
    this.holdersOfKey.set(key, (this.holdersOfKey.get(key) ?? new Set<string>()).add(id));
    return letGo.flatMap((one) => this.letGo(id, one));
  }

  /** Lets go of every claim of the holders `test` picks. Returns the keys no one holds any more. */
  release(test: (holder: DownloadHolder) => boolean): string[] {
    const unclaimed: string[] = [];
    for (const [id, { holder, keys }] of [...this.holders]) {
      if (!test(holder)) continue;
      for (const key of [...keys]) unclaimed.push(...this.letGo(id, key));
    }
    return unclaimed;
  }

  /** The window's page or view `scope` ended (a page closed): its claims go, and none is taken under it again. */
  endScope(windowId: number, generation: number, scope: string): string[] {
    const life = this.lifeOf(windowId);
    if (generation === life.generation) life.ended.add(scope);
    return this.release((holder) => holder.windowId === windowId && holder.generation === generation && holder.scope === scope);
  }

  /**
   * The window's page loaded again (Reload) as `generation`: every claim of the generations before goes, and none is
   * taken by them again. The scopes they ended go with them.
   */
  startGeneration(windowId: number, generation: number): string[] {
    this.windows.set(windowId, { generation, ended: new Set(), closed: false });
    return this.release((holder) => holder.windowId === windowId && holder.generation < generation);
  }

  /** The window closed: every claim of it goes, and none is taken by it again. */
  closeWindow(windowId: number): string[] {
    const life = this.lifeOf(windowId);
    life.closed = true;
    life.ended.clear();
    return this.release((holder) => holder.windowId === windowId);
  }

  private lifeOf(windowId: number): { generation: number; ended: Set<string>; closed: boolean } {
    let life = this.windows.get(windowId);
    if (!life) this.windows.set(windowId, (life = { generation: 0, ended: new Set(), closed: false }));
    return life;
  }

  /** Whether the holder may still claim: its window open, its generation the window's, its scope not ended. */
  private isLive(holder: DownloadHolder): boolean {
    const life = this.windows.get(holder.windowId);
    if (!life) return true;
    return !life.closed && holder.generation === life.generation && !life.ended.has(holder.scope);
  }

  isClaimed(key: string): boolean {
    return this.holdersOfKey.has(key);
  }

  /** Whether `holder` holds `key` now. */
  holds(holder: DownloadHolder, key: string): boolean {
    return this.holders.get(holderId(holder))?.keys.has(key) === true;
  }

  /** `holder` no longer needs `key` (the disk had it after all). Returns the keys no one holds any more. */
  unclaim(holder: DownloadHolder, key: string): string[] {
    return this.holds(holder, key) ? this.letGo(holderId(holder), key) : [];
  }

  private letGo(id: string, key: string): string[] {
    const held = this.holders.get(id)!;
    held.keys.delete(key);
    if (held.keys.size === 0) this.holders.delete(id);
    const holders = this.holdersOfKey.get(key);
    holders?.delete(id);
    if (holders && holders.size > 0) return [];
    this.holdersOfKey.delete(key);
    return [key];
  }
}

/** A holder as one string, however its object was built: what its claims are kept by. */
export function holderId(holder: DownloadHolder): string {
  switch (holder.kind) {
    case 'window':
      return JSON.stringify([holder.kind, holder.windowId, holder.generation, holder.scope]);
    case 'pendingChange':
      return JSON.stringify([holder.kind, holder.windowId, holder.generation, holder.scope, holder.workspacePath, holder.path]);
  }
}

/** The holder of a pending change's loaded revision, read for a window's scope (Changes). */
export function pendingChangeHolder({ windowId, generation, scope }: WindowHolder, workspacePath: string, path: string): DownloadHolder {
  return { kind: 'pendingChange', windowId, generation, scope, workspacePath, path };
}

/**
 * The holders of changes the workspace no longer has pending (`paths`, those `cm status` listed): checked in, undone,
 * or gone with an update or a switch.
 */
export function goneFromPendingChanges(workspacePath: string, paths: readonly string[]): (holder: DownloadHolder) => boolean {
  const pending = new Set(paths);
  return (holder) => holder.kind === 'pendingChange' && holder.workspacePath === workspacePath && !pending.has(holder.path);
}
