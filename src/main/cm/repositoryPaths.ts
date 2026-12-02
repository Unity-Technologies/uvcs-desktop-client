import type { FoundPath } from '@shared/domain/explorer';
import { recordFormat, type ReadRecord } from './formatRecords';
import { parseXlinkName } from './xlinkName';

const FIELDS = ['type', 'path', 'name'];

/**
 * Every item of the repository's tree at `treeSpec` (`cs:12@game@local`), its type, path and name, which tells an
 * xlink (`parseXlinkName`): one `cm ls -R`, the whole tree, xlinked repositories included, as Browse repository loads
 * it. `cm` sends it all once its tree is built, nothing before, and it is read record by record as it arrives
 * (`readListedPath`), never held whole.
 */
export function repositoryPathsArgs(treeSpec: string): string[] {
  return ['ls', '/', '-R', `--tree=${treeSpec}`, `--format=${recordFormat(FIELDS)}`];
}

/**
 * One record of `repositoryPathsArgs`: the item, its path without the leading slash; none for the root itself. On
 * Windows `cm` joins the path below the root with backslashes (`/Assets\Player.cs`): read as the tree names it.
 */
export const readListedPath: ReadRecord<FoundPath> = ([type, path, name = '']) => {
  const relative = path?.replaceAll('\\', '/').replace(/^\//, '') ?? '';
  if (!relative) return undefined;
  // `cm ls` lists an xlink as a folder (`dir`) of the tree, named after its target, and walks into it.
  const isDirectory = type === 'dir';
  return isDirectory && parseXlinkName(name) ? { path: relative, isDirectory, xlink: true } : { path: relative, isDirectory };
};

/**
 * One item as a line of a tree's file on disk (`RepositoryPathSearch`): `d`, `f` or `x` (an xlink), then its path. An
 * item whose path holds a line break (which Windows can't even write) is left out (`''`): every line is one item.
 */
export function listedPathLine({ path, isDirectory, xlink }: FoundPath): string {
  if (path.includes('\n') || path.includes('\r')) return '';
  return `${xlink ? 'x' : isDirectory ? 'd' : 'f'}${path}\n`;
}

/** A line written by `listedPathLine`, its line break already gone; none for an empty or unknown one. */
export function readListedPathLine(line: string): FoundPath | undefined {
  const kind = line[0];
  if ((kind !== 'd' && kind !== 'f' && kind !== 'x') || line.length < 2) return undefined;
  const path = line.slice(1);
  return kind === 'x' ? { path, isDirectory: true, xlink: true } : { path, isDirectory: kind === 'd' };
}
