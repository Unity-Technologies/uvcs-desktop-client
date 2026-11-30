// The loaded revisions of files removed with `cm rm`, which the workspace's tree no longer lists: what Find in files
// reads as their version before in Changes. Named in one `cm fileinfo` of them all (`removedItemsArgs`), as the diff of
// one removed file names it (`saveLoadedRevision`), and kept while the workspace doesn't change (`generationOf`, which
// the watcher moves on). Their bytes are read by spec, kept with this session's downloads
// (`RevisionDownloads.readSpec`).

import type { CmClient } from '../cm/CmClient';
import { readRemovedItemInfo, removedItemsArgs, removedItemSpecs, type RemovedItemInfo, type RemovedRevision } from '../cm/removedItemSpec';

export class RemovedRevisions {
  /** What `cm fileinfo` told of each removed file (null: no loaded revision), per workspace, while it doesn't change. */
  private readonly told = new Map<string, { generation: number; revisions: Map<string, RemovedRevision | null> }>();

  constructor(
    private readonly cm: Pick<CmClient, 'queryRecords'>,
    /** How many times the workspace was seen to change (`WorkspaceCopies.generationOf`). */
    private readonly generationOf: (workspacePath: string) => number,
  ) {}

  /**
   * The loaded revision of each removed file, by its workspace path; none for one with no loaded revision. A listing
   * that fails tells what it listed before failing.
   */
  async revisionsAt(workspacePath: string, paths: readonly string[]): Promise<Map<string, RemovedRevision>> {
    const generation = this.generationOf(workspacePath);
    const known = this.told.get(workspacePath);
    const revisions = known?.generation === generation ? known.revisions : new Map<string, RemovedRevision | null>();
    const unknown = paths.filter((path) => !revisions.has(path));
    if (unknown.length > 0) {
      const told: RemovedItemInfo[] = [];
      const keep = (fields: string[]): undefined => void told.push(readRemovedItemInfo(fields)!);
      let failed = false;
      for (const args of removedItemsArgs(workspacePath, unknown)) {
        await this.cm.queryRecords(args, keep, { cwd: workspacePath }).catch(() => (failed = true));
      }
      const named = removedItemSpecs(told, unknown);
      // A listing that failed tells nothing for sure of what it didn't name: the next search asks again.
      for (const path of unknown) if (named.has(path) || !failed) revisions.set(path, named.get(path) ?? null);
      if (generation === this.generationOf(workspacePath)) this.told.set(workspacePath, { generation, revisions });
    }
    return new Map(paths.flatMap((path) => (revisions.get(path) ? [[path, revisions.get(path)!] as const] : [])));
  }
}
