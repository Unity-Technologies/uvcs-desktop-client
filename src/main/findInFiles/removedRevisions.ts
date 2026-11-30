// The loaded revisions of files removed with `cm rm`, which the workspace's tree no longer lists: what Find in files
// reads as their version before in Changes. Named in one `cm fileinfo` of them all (`removedItemsArgs`), read in one
// `cm cat` of those asked together (`RevisionCat`), as the diff of one removed file reads it (`saveLoadedRevision`).
// Both are kept for the next search: what `cm fileinfo` told while the workspace doesn't change (`generationOf`, which
// the watcher moves on), and the bytes for the session, by spec, as a revision's content never changes.

import { readFile } from 'node:fs/promises';
import type { Place } from '@shared/domain/place';
import type { CmClient } from '../cm/CmClient';
import { readRemovedItemInfo, removedItemsArgs, removedItemSpecs, type RemovedItemInfo, type RemovedRevision } from '../cm/removedItemSpec';
import type { RevisionCat } from '../files/RevisionCat';
import { withTempPath } from '../files/tempFile';

/** The most bytes of removed files' revisions kept for the session; the oldest read go first. */
export const MAX_KEPT_REMOVED_BYTES = 64 * 1024 * 1024;

export class RemovedRevisions {
  /** What `cm fileinfo` told of each removed file (null: no loaded revision), per workspace, while it doesn't change. */
  private readonly told = new Map<string, { generation: number; revisions: Map<string, RemovedRevision | null> }>();
  /** The revisions read, by spec, the latest read last. */
  private readonly kept = new Map<string, Buffer>();
  private keptBytes = 0;

  constructor(
    private readonly cm: Pick<CmClient, 'queryRecords'>,
    private readonly revisionCat: Pick<RevisionCat, 'save'>,
    /** How many times the workspace was seen to change (`WorkspaceCopies.generationOf`). */
    private readonly generationOf: (workspacePath: string) => number,
    private readonly maxKeptBytes = MAX_KEPT_REMOVED_BYTES,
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

  /**
   * The revision's bytes: kept from a search before, else saved by `cm cat` with the others asked at once, then read.
   */
  async read(place: Place, { spec, repository }: RemovedRevision): Promise<Buffer> {
    const kept = this.kept.get(spec);
    if (kept) {
      this.kept.delete(spec);
      this.kept.set(spec, kept);
      return kept;
    }
    const bytes = await withTempPath(async (target) => {
      await this.revisionCat.save(place, { spec, repository }, target);
      return readFile(target);
    });
    this.keep(spec, bytes);
    return bytes;
  }

  private keep(spec: string, bytes: Buffer): void {
    if (bytes.length > this.maxKeptBytes) return;
    // Two searches may have read it at once: kept once.
    this.keptBytes -= this.kept.get(spec)?.length ?? 0;
    this.kept.delete(spec);
    this.kept.set(spec, bytes);
    this.keptBytes += bytes.length;
    for (const [oldest, oldBytes] of this.kept) {
      if (this.keptBytes <= this.maxKeptBytes) break;
      this.kept.delete(oldest);
      this.keptBytes -= oldBytes.length;
    }
  }
}
