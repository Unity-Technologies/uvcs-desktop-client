// Who needs each of the session's downloads kept (`RevisionDownloads`; docs/features/find-in-files.md "What's kept, and
// for how long"). Each user of a download holds a claim on it: a page's Find in files, the pending changes Changes
// searched, a model's materials, a repository's tree. A download is deleted when its last claim goes, so two users
// sharing a revision never delete each other's file. Only the decisions: the files are `RevisionDownloads`'.

/**
 * A user of downloads. A window's names what one of its pages or views reads (`scope`, the window's own name for it:
 * `api.downloads.release`); each change of a workspace's pending changes holds its own, as the change it is the past
 * of goes on its own (checked in, undone); a repository's tree at a point holds the `.meta` files it read while it is
 * kept (`RepositoryTrees`).
 */
export type DownloadHolder =
  | { kind: 'window'; windowId: number; scope: string }
  | { kind: 'pendingChange'; windowId: number; scope: string; workspacePath: string; path: string }
  | { kind: 'tree'; tree: string };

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
   * go of the one it held (an update or a switch loaded another). Returns the keys no one holds any more.
   */
  claim(holder: DownloadHolder, key: string): string[] {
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

/** One holder's claims, however its object was built. */
function holderId(holder: DownloadHolder): string {
  switch (holder.kind) {
    case 'window':
      return JSON.stringify([holder.kind, holder.windowId, holder.scope]);
    case 'pendingChange':
      return JSON.stringify([holder.kind, holder.windowId, holder.scope, holder.workspacePath, holder.path]);
    case 'tree':
      return JSON.stringify([holder.kind, holder.tree]);
  }
}

/** The holder of a pending change's loaded revision, read for a window's scope (Changes). */
export function pendingChangeHolder({ windowId, scope }: WindowHolder, workspacePath: string, path: string): DownloadHolder {
  return { kind: 'pendingChange', windowId, scope, workspacePath, path };
}

/** Every holder of a window: what its pages and views read. */
export function ofWindow(windowId: number): (holder: DownloadHolder) => boolean {
  return (holder) => holder.kind !== 'tree' && holder.windowId === windowId;
}

/** A window's scope: a page closed, the Changes of a workspace it left. */
export function ofScope(windowId: number, scope: string): (holder: DownloadHolder) => boolean {
  return (holder) => holder.kind !== 'tree' && holder.windowId === windowId && holder.scope === scope;
}

/**
 * The holders of changes the workspace no longer has pending (`paths`, those `cm status` listed): checked in, undone,
 * or gone with an update or a switch.
 */
export function goneFromPendingChanges(workspacePath: string, paths: readonly string[]): (holder: DownloadHolder) => boolean {
  const pending = new Set(paths);
  return (holder) => holder.kind === 'pendingChange' && holder.workspacePath === workspacePath && !pending.has(holder.path);
}
