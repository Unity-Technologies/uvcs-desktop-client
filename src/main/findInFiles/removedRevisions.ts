// The loaded revisions of files removed with `cm rm`, which the workspace's tree no longer lists: what Find in files
// reads as their version before in Changes. Named in one `cm fileinfo` of them all (`removedItemsArgs`), read in one
// `cm cat` of those asked together (`RevisionCat`), as the diff of one removed file reads it (`saveLoadedRevision`).

import { readFile } from 'node:fs/promises';
import type { Place } from '@shared/domain/place';
import type { CmClient } from '../cm/CmClient';
import { readRemovedItemInfo, removedItemsArgs, removedItemSpecs, type RemovedItemInfo, type RemovedRevision } from '../cm/removedItemSpec';
import type { RevisionCat } from '../files/RevisionCat';
import { withTempPath } from '../files/tempFile';
import { toAbsolutePath } from '../files/workspacePaths';

export class RemovedRevisions {
  constructor(
    private readonly cm: Pick<CmClient, 'queryRecords'>,
    private readonly revisionCat: Pick<RevisionCat, 'save'>,
  ) {}

  /**
   * The loaded revision of each removed file, by its workspace path; none for one with no loaded revision. A listing
   * that fails tells what it listed before failing.
   */
  async revisionsAt(workspacePath: string, paths: readonly string[]): Promise<Map<string, RemovedRevision>> {
    if (paths.length === 0) return new Map();
    const told: RemovedItemInfo[] = [];
    const keep = (fields: string[]): undefined => void told.push(readRemovedItemInfo(fields)!);
    for (const args of removedItemsArgs(paths.map((path) => toAbsolutePath(workspacePath, path)))) {
      await this.cm.queryRecords(args, keep, { cwd: workspacePath }).catch(() => undefined);
    }
    return removedItemSpecs(told, paths);
  }

  /** The revision's bytes, saved by `cm cat` with the others asked at once, then read. */
  read(place: Place, { spec, repository }: RemovedRevision): Promise<Buffer> {
    return withTempPath(async (target) => {
      await this.revisionCat.save(place, { spec, repository }, target);
      return readFile(target);
    });
  }
}
