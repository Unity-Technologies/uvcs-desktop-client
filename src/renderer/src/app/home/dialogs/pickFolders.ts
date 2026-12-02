import type { RepositoryTreePoint, TreeItem } from '@shared/domain/explorer';
import { checkStateOf, downloadRules, type DownloadTree, type DownloadedChoices } from '../../../features/partialWorkspace/downloadSelection';
import { downloadTreeOf } from '../../../features/partialWorkspace/downloadTree';
import { initialPicks, type DownloadPicks } from '../../../features/partialWorkspace/downloadPicks';
import type { NewWorkspaceStep } from './newWorkspaceForm';

const ROOT = '';

/**
 * What the New workspace dialog's folder page shows: the tree of /main, where `cm workspace create` puts every new
 * workspace, read from the server a folder at a time as it opens (`repositoryListingQuery`), with no workspace yet.
 */
export const NEW_WORKSPACE_TREE: Extract<RepositoryTreePoint, { kind: 'branch' }> = { kind: 'branch', branch: '/main' };

/** What the user did on the folder page, kept while they go back to the first page and forward again. */
export interface FolderPicks extends DownloadPicks {
  /** The repository the picks are of: a repository named again on the first page starts afresh. */
  repository: string;
  /** What the search holds: another repository's starts empty too. */
  query: string;
}

/**
 * The picks the folder page opens with: those made before for the same repository, else none, every folder closed
 * and nothing ticked, since a new workspace downloads only what the user picks.
 */
export function picksFor(kept: FolderPicks | undefined, repository: string): FolderPicks {
  if (kept?.repository === repository) return kept;
  return { repository, query: '', ...initialPicks() };
}

/** A new workspace holds nothing: its root is read, with nothing loaded below it, so every item starts unticked. */
const NOTHING_LOADED: ReadonlyMap<string, readonly string[]> = new Map([[ROOT, []]]);

/** The tree to pick from, from the repository's folders read so far. */
export function pickTreeOf(listings: ReadonlyMap<string, readonly TreeItem[]>): DownloadTree {
  return downloadTreeOf(listings, NOTHING_LOADED);
}

/**
 * What the workspace downloads, in the fewest paths: a folder ticked whole is one path, with everything below it
 * (`downloadRules`, every rule a download in a workspace that holds nothing).
 */
export function pickedPaths(tree: DownloadTree, choices: DownloadedChoices): string[] {
  return downloadRules(tree, choices).map((rule) => rule.path);
}

/**
 * The one quick toggle above the tree: Select all ticks everything; once anything is ticked it becomes Clear, which
 * unticks everything. Null until the root is read, with nothing to tick.
 */
export function bulkPick(tree: DownloadTree, choices: DownloadedChoices): { label: 'Select all' | 'Clear'; choices: DownloadedChoices } | null {
  if (!tree.items.has(ROOT)) return null;
  if (checkStateOf(ROOT, tree, choices) === false) return { label: 'Select all', choices: new Map([[ROOT, true]]) };
  return { label: 'Clear', choices: new Map() };
}

/** How much is picked, in a few words. */
export function pickSummary(paths: readonly string[]): string {
  if (paths.length === 0) return 'Nothing picked yet';
  return `${paths.length} ${paths.length === 1 ? 'item' : 'items'} to download`;
}

/**
 * Whether the folder page's Create workspace can run, from the step it runs (`newWorkspaceStep` with the paths picked):
 * one that creates, which needs something picked and isn't already creating. It also waits while a search's result
 * ticked waits for the folders above it to be read (`choicesAwaitReads`): until then the paths leave it out.
 */
export function canCreatePicked(step: NewWorkspaceStep | null, awaitingReads: boolean): boolean {
  return step?.kind === 'create' && !awaitingReads;
}

/** What the page says under its title. */
export function pickPageDescription(repositoryName: string): string {
  return `Pick the folders and files to download from ${repositoryName.trim()}. You can change them anytime.`;
}

/** What stands in for the tree when there's none to show: a repository that holds nothing yet has nothing to pick. */
export const EMPTY_REPOSITORY_NOTE = 'This repository holds no files yet. Go back to download the whole branch.';

/** The folder page is never shorter than this, so a few folders still have room to open. */
export const MIN_PICK_PAGE_HEIGHT = 320;

/**
 * The folder page's height: the first page's, so the dialog keeps its size as it moves between them, but never less
 * than `MIN_PICK_PAGE_HEIGHT`. Unknown (not measured yet), the least.
 */
export function pickPageHeight(firstPageHeight: number | undefined): number {
  return Math.max(firstPageHeight ?? 0, MIN_PICK_PAGE_HEIGHT);
}
