// Which xlinks are read-only. `cm diff` prints any xlink as `X`; only `cm ls` tells the kinds apart, in the name it
// lists an xlink under (`parseXlinkName`). Listing a folder lists its children, so the xlinks' folders are listed.

import { join } from 'node:path';
import { recordFormat, type ReadRecord } from './formatRecords';
import { parseXlinkName } from './xlinkName';

/** `cm ls` of the folders holding `xlinks` (workspace paths with forward slashes), each folder once. */
export function xlinkFoldersArgs(workspacePath: string, xlinks: readonly string[]): string[] {
  const folders = [...new Set(xlinks.map(folderOf))];
  return ['ls', ...folders.map((folder) => join(workspacePath, ...folder.split('/'))), `--format=${recordFormat(['wkpath', 'name'])}`];
}

/** A listed item's workspace path when it is a read-only xlink. `cm` prints the OS's separator, and macOS's NFD. */
export const readReadOnlyXlink: ReadRecord<string> = ([wkPath = '', name = '']) =>
  parseXlinkName(name)?.writable === false ? wkPath.replaceAll('\\', '/').normalize('NFC') : undefined;

function folderOf(path: string): string {
  const slash = path.lastIndexOf('/');
  return slash === -1 ? '' : path.slice(0, slash);
}
