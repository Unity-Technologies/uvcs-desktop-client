import { posix } from 'node:path';
import { toAbsolutePath } from '../files/workspacePaths';
import { commandLineLength, MAX_COMMAND_LINE } from './commandLineLimit';
import { recordFormat, type ReadRecord } from './formatRecords';
import { child, children, integer, parseXml, text } from './parseXml';

/**
 * A `cm cat` spec for the loaded revision of an item removed with `cm rm`, which its workspace path no longer
 * resolves. Reads `cm fileinfo --xml` of the item's parent directory and of the item, in that order: the parent says
 * which repository the item lives in and where (the children of an xlink live at the root of the xlinked repository;
 * folders under an xlink report paths in it), and the item the changeset of its loaded revision. Null when the item has
 * none (changeset -1: added, or not loaded, like a file the branch deleted), so no `#cs:-1` spec is ever asked for.
 * XML still, as `parseItemDetails`: two items.
 */
export function removedItemSpec(fileinfoXml: string, name: string): string | null {
  const [parent, item] = children(child(parseXml(fileinfoXml, ['FileInfo']), 'FileInfos'), 'FileInfo');
  if (!parent || !item) throw new Error('cm fileinfo returned no information for the removed item.');

  return specOf({ serverPath: text(parent.ServerPath), isXlink: text(parent.IsXlink) === 'true', repSpec: text(parent.RepSpec) }, integer(item.RevisionChangeset), name);
}

/** What tells a removed item's spec: its folder's (where it is, in which repository) and its loaded changeset. */
function specOf(folder: { serverPath: string; isXlink: boolean; repSpec: string }, changeset: number, name: string): string | null {
  if (changeset < 0) return null;
  const directory = folder.isXlink ? '' : folder.serverPath.replace(/\/$/, '');
  return `serverpath:${directory}/${name}#cs:${changeset}@${folder.repSpec}`;
}

const REMOVED_ITEM_FIELDS = ['RelativePath', 'ServerPath', 'IsXlink', 'RepSpec', 'RevisionChangeset', 'Type'];

/**
 * `cm fileinfo` of many removed items at once (`removedItemSpecs`), by their workspace paths: each item after its
 * folder, a folder once per command, as records. One command while a command line takes them, where `removedItemSpec`
 * asks about one.
 */
export function removedItemsArgs(workspacePath: string, paths: readonly string[], platform: NodeJS.Platform = process.platform): string[][] {
  const format = `--format=${recordFormat(REMOVED_ITEM_FIELDS)}`;
  const fixedLength = commandLineLength(['fileinfo', format]);
  const commands: string[][] = [];
  let asked: string[] = [];
  let folders = new Set<string>();
  let length = fixedLength;
  for (const path of paths) {
    const folder = toAbsolutePath(workspacePath, path.includes('/') ? posix.dirname(path) : '', platform);
    const file = toAbsolutePath(workspacePath, path, platform);
    const addedTo = (told: ReadonlySet<string>) => (told.has(folder) ? [file] : [folder, file]);
    if (asked.length > 0 && length + commandLineLength(addedTo(folders)) > MAX_COMMAND_LINE) {
      commands.push(['fileinfo', ...asked, format]);
      asked = [];
      folders = new Set();
      length = fixedLength;
    }
    const added = addedTo(folders);
    folders.add(folder);
    asked.push(...added);
    length += commandLineLength(added);
  }
  if (asked.length > 0) commands.push(['fileinfo', ...asked, format]);
  return commands;
}

/** An item `cm fileinfo` told about (`removedItemsArgs`). */
export interface RemovedItemInfo {
  /** Workspace-relative, `/`-separated, without a leading `/`: `''` for the workspace's root. */
  path: string;
  serverPath: string;
  isXlink: boolean;
  repSpec: string;
  changeset: number;
  /** `txt`, `bin`, `dir`… */
  type: string;
}

export const readRemovedItemInfo: ReadRecord<RemovedItemInfo> = ([relativePath = '', serverPath = '', isXlink = '', repSpec = '', changeset = '', type = '']) => ({
  path: relativePath.replaceAll('\\', '/').replace(/^\/+/, ''),
  serverPath,
  isXlink: isXlink.toLowerCase() === 'true',
  repSpec,
  changeset: Number.parseInt(changeset, 10),
  type,
});

/** A removed file's loaded revision as `cm cat` reads it, and whether it is text. */
export interface RemovedRevision {
  spec: string;
  /** The repository the spec reads in (its folder's), so `cm cat` reads the removed files of one repository together. */
  repository: string;
  text: boolean;
}

/**
 * The `cm cat` spec of each removed file's loaded revision (as `removedItemSpec` makes it), by its workspace path,
 * from what `cm fileinfo` told of it and its folder, and whether it is text. None for one told nothing of, or with no
 * loaded revision.
 */
export function removedItemSpecs(told: readonly RemovedItemInfo[], paths: readonly string[]): Map<string, RemovedRevision> {
  const byPath = new Map(told.map((item) => [item.path, item]));
  const specs = new Map<string, RemovedRevision>();
  for (const path of paths) {
    const item = byPath.get(path);
    const folder = byPath.get(path.includes('/') ? posix.dirname(path) : '');
    const spec = item && folder && Number.isInteger(item.changeset) ? specOf(folder, item.changeset, posix.basename(path)) : null;
    if (item && folder && spec !== null) specs.set(path, { spec, repository: folder.repSpec, text: item.type === 'txt' });
  }
  return specs;
}
