import type { FoundPath } from '@shared/domain/explorer';
import { integerValue, recordFormat, type ReadRecord } from './formatRecords';
import { parseXlinkName } from './xlinkName';

const FIELDS = ['type', 'path', 'name', 'size'];

/** An item of a repository's whole tree, and its size in bytes: 0 for a folder. */
export interface ListedPath {
  item: FoundPath;
  size: number;
}

/**
 * Every item of the repository's tree at `treeSpec` (`cs:12@game@local`), its type, path, name, which tells an xlink
 * (`parseXlinkName`), and size: one `cm ls -R`, the whole tree, xlinked repositories included, as Browse repository
 * loads it. The sizes come with the tree `cm` builds, no extra read of the server's. `cm` sends it all once its tree
 * is built, nothing before, and it is read record by record as it arrives (`readListedPath`), never held whole.
 */
export function repositoryPathsArgs(treeSpec: string): string[] {
  return ['ls', '/', '-R', `--tree=${treeSpec}`, `--format=${recordFormat(FIELDS)}`];
}

/**
 * One record of `repositoryPathsArgs`: the item, its path without the leading slash; none for the root itself. On
 * Windows `cm` joins the path below the root with backslashes (`/Assets\Player.cs`): read as the tree names it.
 */
export const readListedPath: ReadRecord<ListedPath> = ([type, path, name = '', size = '']) => {
  const relative = path?.replaceAll('\\', '/').replace(/^\//, '') ?? '';
  if (!relative) return undefined;
  // `cm ls` lists an xlink as a folder (`dir`) of the tree, named after its target, and walks into it.
  const isDirectory = type === 'dir';
  if (isDirectory) return { item: parseXlinkName(name) ? { path: relative, isDirectory, xlink: true } : { path: relative, isDirectory }, size: 0 };
  return { item: { path: relative, isDirectory }, size: sizeValue(size) };
};

/**
 * One item as a line of a tree's file on disk (`RepositoryPathSearch`): `d` or `x` (an xlink) then its path, or `f`,
 * the file's size, a space and its path. An item whose path holds a line break (which Windows can't even write) is
 * left out (`''`): every line is one item.
 */
export function listedPathLine({ item: { path, isDirectory, xlink }, size }: ListedPath): string {
  if (path.includes('\n') || path.includes('\r')) return '';
  if (!isDirectory) return `f${size} ${path}\n`;
  return `${xlink ? 'x' : 'd'}${path}\n`;
}

/** A line written by `listedPathLine`, its line break already gone; none for an empty or unknown one. */
export function readListedPathLine(line: string): ListedPath | undefined {
  const kind = line[0];
  if (kind === 'f') return readFileLine(line);
  if ((kind !== 'd' && kind !== 'x') || line.length < 2) return undefined;
  const path = line.slice(1);
  return { item: kind === 'x' ? { path, isDirectory: true, xlink: true } : { path, isDirectory: true }, size: 0 };
}

function readFileLine(line: string): ListedPath | undefined {
  const space = line.indexOf(' ');
  if (space < 0 || space === line.length - 1) return undefined;
  return { item: { path: line.slice(space + 1), isDirectory: false }, size: sizeValue(line.slice(1, space)) };
}

/** A file's size as `cm` prints it; one it can't read counts as empty. */
function sizeValue(value: string): number {
  return Math.max(0, integerValue(value));
}
