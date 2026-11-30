// Who needs each of the session's downloads kept (`RevisionDownloads`; docs/features/find-in-files.md "What's kept, and
// for how long"). Each user of a download holds a claim on it: a page's Find in files, the pending changes Changes
// searched, a model's diff. A download is deleted when its last claim goes, so two users
// sharing a revision never delete each other's file. Only the decisions: the files are `RevisionDownloads`'.

/**
 * A user of downloads. A window's names what one of its pages or views reads (`scope`, the window's own name for it:
 * `api.downloads.release`): a page's Find in files, the model its diff shows. Each change of a workspace's pending
 * changes holds its own, as the change it is the past of goes on its own (checked in, undone).
 */
export type DownloadHolder =
  | { kind: 'window'; windowId: number; scope: string; released?: true }
  | { kind: 'pendingChange'; windowId: number; scope: string; workspacePath: string; path: string; released?: true };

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
   * `holder` needs `key` kept. A pending change needs one revision, the one its workspace loaded: claiming another lets
   * go of the one it held (an update or a switch loaded another). A holder whose scope its window released already
   * (`released`: a page closed while what it asked for was on its way) claims nothing. Returns the keys no one holds
   * any more.
   */
  claim(holder: DownloadHolder, key: string): string[] {
    if (holder.released) return [];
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
      return JSON.stringify([holder.kind, holder.windowId, holder.scope]);
    case 'pendingChange':
      return JSON.stringify([holder.kind, holder.windowId, holder.scope, holder.workspacePath, holder.path]);
  }
}

/** The holder of a pending change's loaded revision, read for a window's scope (Changes). */
export function pendingChangeHolder({ windowId, scope, released }: WindowHolder, workspacePath: string, path: string): DownloadHolder {
  return { kind: 'pendingChange', windowId, scope, workspacePath, path, ...(released && { released }) };
}

/** Every holder of a window: what its pages and views read. */
export function ofWindow(windowId: number): (holder: DownloadHolder) => boolean {
  return (holder) => holder.windowId === windowId;
}

/** A window's scope: a page closed, the Changes of a workspace it left. */
export function ofScope(windowId: number, scope: string): (holder: DownloadHolder) => boolean {
  return (holder) => holder.windowId === windowId && holder.scope === scope;
}

/**
 * The holders of changes the workspace no longer has pending (`paths`, those `cm status` listed): checked in, undone,
 * or gone with an update or a switch.
 */
export function goneFromPendingChanges(workspacePath: string, paths: readonly string[]): (holder: DownloadHolder) => boolean {
  const pending = new Set(paths);
  return (holder) => holder.kind === 'pendingChange' && holder.workspacePath === workspacePath && !pending.has(holder.path);
}
