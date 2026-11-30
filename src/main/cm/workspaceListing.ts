// A workspace folder's children as the revisions the workspace loaded: `cm ls <folder> --format=…` of the workspace
// itself, what tells whether its disk holds a revision a view reads (`WorkspaceCopies`). It reads the workspace's
// metadata, not the files' content; `cm` still asks the server for the branches of what it lists (one call for all),
// and for their GUIDs only when they are printed, which this format doesn't.

import type { RevisionFile } from '../files/WorkspaceCopies';
import { commandLineLength, MAX_COMMAND_LINE } from './commandLineLimit';
import { recordFormat, type ReadRecord } from './formatRecords';
import { onLinksThemselves } from './symlinkArgs';
import { listedRevisionId } from './treeItems';

const FIELDS = ['wkpath', 'type', 'revid', 'hash', 'size', 'repspec'];
/** `FIELDS`, and the revision a checkout was checked out from (`parentrevid`), which its `revid` (-1) doesn't tell. */
const LOADED_FIELDS = [...FIELDS, 'parentrevid'];

/** `cm ls` of a workspace folder, by its absolute path: the folder and its children, links as themselves. */
export function workspaceListingArgs(absoluteFolder: string): string[] {
  return onLinksThemselves('ls', absoluteFolder, `--format=${recordFormat(FIELDS)}`);
}

/**
 * `cm ls` of workspace files, by their absolute paths, in as few commands as a command line takes (`MAX_COMMAND_LINE`),
 * each with the files it lists: each file listed as itself, links as themselves. `cm ls` lists each path it is given
 * in turn, in one process and one connection, where a listing per folder costs a command each.
 */
export function workspaceFilesListingArgs(absoluteFiles: readonly string[], fields: readonly string[] = FIELDS): { args: string[]; files: string[] }[] {
  const listing = (files: string[]) => ({ args: onLinksThemselves('ls', ...files, `--format=${recordFormat(fields)}`), files });
  const fixedLength = commandLineLength(listing([]).args);
  const commands: { args: string[]; files: string[] }[] = [];
  let files: string[] = [];
  let length = fixedLength;
  for (const file of absoluteFiles) {
    const fileLength = commandLineLength([file]);
    if (files.length > 0 && length + fileLength > MAX_COMMAND_LINE) {
      commands.push(listing(files));
      files = [];
      length = fixedLength;
    }
    files.push(file);
    length += fileLength;
  }
  if (files.length > 0) commands.push(listing(files));
  return commands;
}

/**
 * A listed file with the revision it was loaded from, and its size and hash (the revision's, even where the file
 * changed since). None for a folder, a checkout (revision -1, the disk's hash) or a private file (no revision).
 */
export const readWorkspaceListedItem: ReadRecord<RevisionFile> = ([wkPath = '', type = '', revid = '', hash = '', size = '', repository = '']) => {
  const revisionId = listedRevisionId(revid);
  if ((type !== 'txt' && type !== 'bin') || revisionId === undefined || revisionId <= 0 || hash === '') return undefined;
  return { path: wkPath.replaceAll('\\', '/'), revision: { revisionId, repository: repository.replace(/^rep:/, '') }, hash, size: size === '' ? -1 : Number(size) };
};

/**
 * `cm ls` of pending changes' files, by their absolute paths, as `workspaceFilesListingArgs` lists them, with what tells
 * the revision a checkout was loaded from (`readLoadedRevision`). A path the workspace's tree doesn't hold (a file
 * removed with `cm rm`) fails the command, which still lists the others.
 */
export function loadedRevisionsListingArgs(absoluteFiles: readonly string[]): { args: string[]; files: string[] }[] {
  return workspaceFilesListingArgs(absoluteFiles, LOADED_FIELDS);
}

/** A revision the workspace loaded at a path, which its file there may have changed since. */
export interface LoadedRevision {
  /**
   * The revision, its size and hash; a checkout's are unknown (`cm ls` lists the disk's), so its disk is never taken
   * for it.
   */
  file: RevisionFile;
  /** Whether it's text (`txt`), as opposed to binary: a binary's lines aren't searched. */
  text: boolean;
  /** The file is checked out: the revision is the one it was checked out from. */
  checkout: boolean;
}

/**
 * A listed file (`loadedRevisionsListingArgs`) with the revision the workspace loaded there: its own (`revid`), or, for a
 * checkout (revid -1), the one it was checked out from (`parentrevid`). None for a folder, an added or a private file
 * (no revision).
 */
export const readLoadedRevision: ReadRecord<LoadedRevision> = ([wkPath = '', type = '', revid = '', hash = '', size = '', repository = '', parentRevid = '']) => {
  if (type !== 'txt' && type !== 'bin') return undefined;
  const revisionId = listedRevisionId(revid) ?? -1;
  const checkout = revisionId <= 0;
  const loadedId = checkout ? (listedRevisionId(parentRevid) ?? -1) : revisionId;
  if (loadedId <= 0 || (!checkout && hash === '')) return undefined;
  const revision = { revisionId: loadedId, repository: repository.replace(/^rep:/, '') };
  const file: RevisionFile = { path: wkPath.replaceAll('\\', '/'), revision, hash: checkout ? null : hash, size: checkout || size === '' ? -1 : Number(size) };
  return { file, text: type === 'txt', checkout };
};
