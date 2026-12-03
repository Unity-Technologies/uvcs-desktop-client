import { directoryConflictIdentity } from '@shared/domain/directoryConflictIdentity';
import type { FileConflict, MergeOperation, MergePlan } from '@shared/domain/merge';
import type { WorkspaceSelector } from '@shared/domain/workspace';
import { spec } from '@shared/domain/specs';
import type { CmClient } from '../cm/CmClient';
import type { PrintedMergePlan } from '../cm/mergeOutput';
import { notInTreePaths } from '../cm/missingItem';
import { readTreeItem, TREE_ITEM_FORMAT, type ListedTreeItem } from '../cm/treeItems';
import { readWorkspaceLoad } from '../cm/workspaceStatus';
import { revisionFilesOf, type WorkspaceCopies } from '../files/WorkspaceCopies';
import { conflictFolderOf, readConflictListing, withDirectoryRepositories, type ConflictListing } from './directoryConflictRepositories';

type PrintedFileConflict = PrintedMergePlan['fileConflicts'][number];

/** The conflicts of a merge as completed before any directory decision (`withConflictRepositories`' `known`). */
export type KnownConflicts = Pick<MergePlan, 'fileConflicts' | 'directoryConflicts'>;

/**
 * The plan with the repository of each conflicting file, and its revision in the destination. `cm merge` prints a file
 * under a writable xlink with the xlinked repository's item id and changesets, never the repository, and
 * `itemid:27#cs:12` reads the merged one's item 27, another file. One `cm ls` of the conflicting files in the
 * destination's tree reads each one's (it crosses xlinks), and only when some conflict. The destination's
 * revisions it lists are remembered with their hashes (`copies`): the workspace's disk serves each one its file has. Its
 * type tells a binary (`destinationIsBinary`) with no byte read. The same `cm ls` lists the folders holding directory
 * conflicts, which tell the repository each one is in (`withDirectoryRepositories`); a folder the destination's tree
 * doesn't hold leaves it unknown.
 *
 * `known`: the conflicts this merge completed already, before a directory decision (`DirectoryDecisions`): directory
 * conflicts are taken as they were, by their identity. The
 * decision may have moved them to a path the destination's tree doesn't hold (a folder moved apart on both sides, kept
 * where the source put it), but they are the same items with the same revisions: they're taken as they were, at their
 * new path, and only the others are listed. A decision can also reveal a file conflict `cm` held back under it, at a
 * path the destination's tree may not hold (a file the destination moved into a folder added on both sides, back where
 * the source has it once the incoming folder is kept): those `cm` names as not in the tree (`notInTreePaths`) are
 * listed in the source's tree instead (`revealedInSource`), the others listed again.
 */
export async function withConflictRepositories(
  cm: CmClient,
  workspacePath: string,
  request: MergeOperation,
  plan: PrintedMergePlan,
  copies?: Pick<WorkspaceCopies, 'remember'>,
  known?: KnownConflicts,
): Promise<MergePlan> {
  const knownByItem = new Map((known?.fileConflicts ?? []).map((conflict) => [sameItemKey(conflict), conflict]));
  const knownDirectories = new Map((known?.directoryConflicts ?? []).map((conflict) => [directoryConflictIdentity(conflict), conflict]));
  const unknown = plan.fileConflicts.filter((conflict) => !knownByItem.has(sameItemKey(conflict)));
  const folders = [
    ...new Set(plan.directoryConflicts.filter((conflict) => !knownDirectories.has(directoryConflictIdentity(conflict))).map(conflictFolderOf)),
  ];
  const completed = (listing: readonly ConflictListing[], revealed: readonly FileConflict[] = []): MergePlan => {
    const items = listing.flatMap((record) => (record.kind === 'item' ? [record.item] : []));
    const folderRepositories = new Map(listing.flatMap((record) => (record.kind === 'folder' ? [[record.path, record.repository] as const] : [])));
    const withFiles = withRepositories(plan, items, new Map([...knownByItem, ...revealed.map((conflict) => [sameItemKey(conflict), conflict] as const)]));
    return { ...withFiles, directoryConflicts: withDirectoryRepositories(plan.directoryConflicts, folderRepositories, knownDirectories) };
  };
  if (unknown.length === 0 && folders.length === 0) return completed([]);
  const tree = destinationTree(request, plan) ?? (await loadedTree(cm, workspacePath));
  const list = (conflicts: PrintedFileConflict[], inFolders: string[], inTree: string): Promise<ConflictListing[]> =>
    conflicts.length === 0 && inFolders.length === 0
      ? Promise.resolve([])
      : cm.queryRecords(conflictListingArgs([...conflicts.map((conflict) => conflict.path), ...inFolders], inTree), readConflictListing, { cwd: workspacePath });

  let listing: ConflictListing[];
  let revealed: FileConflict[] = [];
  try {
    listing = await list(unknown, folders, tree);
  } catch (error) {
    const missing = new Set(notInTreePaths(error));
    const elsewhere = unknown.filter((conflict) => missing.has(conflict.path));
    const missingFolders = folders.filter((folder) => missing.has(folder));
    const source = sourceTree(plan);
    // A folder the destination's tree doesn't hold leaves its conflicts' repository unknown. A file is looked for in
    // the source's tree only after a decision, and only for the paths `cm` names: any other failure is the listing's own.
    if (elsewhere.length === 0 && missingFolders.length === 0) throw error;
    if (elsewhere.length > 0 && (known === undefined || source === null)) throw error;
    const [inDestination, inSource] = await Promise.all([
      list(unknown.filter((conflict) => !missing.has(conflict.path)), folders.filter((folder) => !missing.has(folder)), tree),
      elsewhere.length > 0 ? cm.queryRecords(conflictListingArgs(elsewhere.map((conflict) => conflict.path), source!), readTreeItem, { cwd: workspacePath }) : [],
    ]);
    listing = inDestination;
    revealed = revealedInSource(elsewhere, inSource);
  }
  const conflictPaths = new Set(unknown.map((conflict) => conflict.path.replace(/^\//, '')));
  copies?.remember(workspacePath, revisionFilesOf(listing.flatMap((record) => (record.kind === 'item' && conflictPaths.has(record.item.path) ? [record.item] : []))));
  return completed(listing, revealed);
}

/** The tree the merge comes from: its source contributor, unless a shelve, whose tree can't be listed. */
function sourceTree(plan: PrintedMergePlan): string | null {
  const source = plan.contributors?.source.changesetId;
  return source !== undefined && source >= 0 ? spec.changeset(source) : null;
}

/**
 * Revealed file conflicts completed from their listing in the source's tree, which crosses xlinks: the repository
 * their item and changesets belong to, and whether `cm` keeps them as binaries, the source's type standing for the
 * destination's (whose tree has no such path: a type changed on one side alone is all it can miss). The source's
 * revision isn't the destination's: they keep none, their destination read as their item at its changeset
 * (`destinationVersionSpec`).
 */
function revealedInSource(conflicts: PrintedFileConflict[], listed: readonly ListedTreeItem[]): FileConflict[] {
  const byPath = new Map(listed.map((item) => [item.path, item]));
  return conflicts.map((conflict) => {
    const item = byPath.get(conflict.path.replace(/^\//, ''));
    if (!item?.repository) throw new Error(`Couldn't tell which repository ${conflict.path} is in.`);
    return { ...conflict, destinationPath: conflict.path, repository: item.repository, destinationIsBinary: item.itemType === 'binaryFile' };
  });
}

/**
 * A conflicting file the way `cm merge` prints it again after a directory decision: its item and the changesets it
 * merges, which a decision never changes, unlike its path. An xlinked repository's item has its own changesets.
 */
function sameItemKey(conflict: PrintedFileConflict): string {
  return [conflict.itemId, conflict.baseChangeset, conflict.sourceChangeset, conflict.destinationChangeset].join('|');
}

/**
 * The tree the merge goes into: its destination contributor, else the branch merged into. Null for a workspace merge
 * whose contributors `cm` didn't print: the workspace's loaded changeset is its destination then.
 */
export function destinationTree(request: MergeOperation, plan: PrintedMergePlan): string | null {
  const destination = plan.contributors?.destination.changesetId;
  if (destination !== undefined) return spec.changeset(destination);
  return request.destinationBranch ? spec.branch(request.destinationBranch) : null;
}

/**
 * The workspace's loaded changeset. A workspace on a shelve takes no merges: `cm` finds no branch to check out on. A
 * partial workspace takes none either, even on a changeset: on a branch it has no one changeset whose files the
 * conflicts could be listed from (`loadedChangesetOf`), and a merge needs the whole tree, which it didn't download.
 */
async function loadedTree(cm: CmClient, workspacePath: string): Promise<string> {
  const { selector, loadedChangeset, partial } = await readWorkspaceLoad(cm, workspacePath);
  if (loadedChangeset === null || partial) throw new Error(noLoadedTreeMessage(selector));
  return spec.changeset(loadedChangeset);
}

/** Why a workspace with no loaded changeset can't take a merge. */
export function noLoadedTreeMessage(selector: WorkspaceSelector): string {
  return selector.kind === 'shelve'
    ? "A workspace on a shelve can't take a merge. Switch it to a branch first."
    : "A partial workspace can't take a merge. Update it, or merge in a standard workspace.";
}

/** `cm ls` in `tree` of the conflicting files, and of the folders holding directory conflicts (`conflictFolderOf`). */
export function conflictListingArgs(paths: readonly string[], tree: string): string[] {
  return ['ls', ...paths, `--tree=${tree}`, TREE_ITEM_FORMAT];
}

/**
 * Completes the plan's conflicts with the repositories, revisions and types `cm ls` listed for their paths, or as they
 * were completed before (`known`, by `sameItemKey`).
 */
export function withRepositories(plan: PrintedMergePlan, listed: readonly ListedTreeItem[], known: ReadonlyMap<string, FileConflict> = new Map()): MergePlan {
  const byPath = new Map(listed.map((item) => [item.path, item]));
  return {
    ...plan,
    fileConflicts: plan.fileConflicts.map((conflict) => {
      const before = known.get(sameItemKey(conflict));
      if (before) return { ...before, path: conflict.path };
      const item = byPath.get(conflict.path.replace(/^\//, ''));
      if (!item?.repository) throw new Error(`Couldn't tell which repository ${conflict.path} is in.`);
      if (item.revisionId <= 0) throw new Error(`Couldn't tell which version of ${conflict.path} the destination has.`);
      return {
        ...conflict,
        destinationPath: conflict.path,
        repository: item.repository,
        destinationRevisionId: item.revisionId,
        destinationIsBinary: item.itemType === 'binaryFile',
      };
    }),
  };
}
