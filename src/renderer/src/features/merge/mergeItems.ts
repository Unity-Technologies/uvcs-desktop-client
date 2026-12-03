import { directoryConflictIdentity } from '@shared/domain/directoryConflictIdentity';
import type { DirectoryConflict, DirectoryConflictResolution, DirectoryDecision, MergeChange, MergePlan } from '@shared/domain/merge';
import { repositoryKey, repositorySpecParts } from '@shared/domain/repository';
import { comparePaths } from '@shared/pathOrder';
import { ownTone, statusTones } from '../../components/changeFilter';
import { viewOfferFor } from '../../components/fileListViewMenuModel';
import type { GroupedFileListFacts } from '../../components/statusGroups';
import type { StatusTone } from '../../components/StatusBadge';
import { withoutRepeatedFolders } from '../../lib/enclosingFolders';
import { hasMetaAlike } from '../../lib/unityMetaPairs';
import type { GroupedTreeRow, TreeGroup } from '../../lib/groupedPathTree';
import type { ConflictedFile, FileConflictState } from './resolve/useFileConflicts';

/**
 * Something in the merge the user can look at: a conflict to decide or a change that applies cleanly. `path` is
 * where it is, without the root ("src/app.ts"), as the list shows it. Items come from the plan and the directory
 * decisions alone, and change only with them: where a conflict stands is the `MergeProgress`.
 */
export type MergeItem = { key: string; path: string } & (
  /** `xlinkedRepository`: the repository of a conflict inside a writable xlink, which deciding it changes. */
  | { kind: 'directoryConflict'; conflict: DirectoryConflict; xlinkedRepository?: string }
  | { kind: 'fileConflict'; file: ConflictedFile }
  | { kind: 'change'; change: MergeChange }
);

/**
 * Where the conflicts stand: each file's state, by its key, as its versions load and the user decides, and each
 * directory conflict's resolution applied, by its identity (`directoryConflictIdentity`), with the one being applied.
 * Kept apart from the items: thousands of them are sorted and laid out once, and a status changing (thousands do while
 * the versions load) only draws again the rows that show it.
 */
export interface MergeProgress {
  fileStates: ReadonlyMap<string, FileConflictState>;
  directoryResolutions: ReadonlyMap<string, DirectoryConflictResolution>;
  /** The identity of the directory conflict whose decision is being applied, if one is. */
  applyingDirectory: string | null;
}

export function mergeProgress(
  fileStates: readonly FileConflictState[],
  directoryResolutions: ReadonlyMap<string, DirectoryConflictResolution>,
  applyingDirectory: string | null = null,
): MergeProgress {
  return { fileStates: new Map(fileStates.map((state) => [state.file.key, state])), directoryResolutions, applyingDirectory };
}

/** A directory conflict's resolution applied; none while it waits for the user. */
export function directoryResolutionOf(item: Extract<MergeItem, { kind: 'directoryConflict' }>, progress: MergeProgress): DirectoryConflictResolution | undefined {
  return progress.directoryResolutions.get(directoryConflictIdentity(item.conflict));
}

/** Whether the directory conflict's decision is being applied. */
export function isApplying(item: Extract<MergeItem, { kind: 'directoryConflict' }>, progress: MergeProgress): boolean {
  return progress.applyingDirectory === directoryConflictIdentity(item.conflict);
}

/** A conflicting file's state: every file of the plan has one, from the first render (`useFileConflicts`). */
export function fileStateOf(item: Extract<MergeItem, { kind: 'fileConflict' }>, progress: MergeProgress): FileConflictState {
  const state = progress.fileStates.get(item.file.key);
  if (!state) throw new Error(`No state for the conflicting file ${item.file.key}`);
  return state;
}

/**
 * The merge page's groups: the directory conflicts, those inside each writable xlink (one group per repository), the
 * file conflicts, and what applies cleanly.
 */
export type MergeGroup = 'directoryConflicts' | 'xlinkedDirectoryConflicts' | 'fileConflicts' | 'changes';

export const MERGE_GROUP_TIPS: Record<MergeGroup, string> = {
  directoryConflicts: 'Moved, deleted or added on both sides in ways that clash',
  xlinkedDirectoryConflicts: 'Inside a writable xlink: deciding them changes its repository',
  fileConflicts: 'Changed on both sides',
  changes: 'Changed on one side only',
};

/**
 * Conflicts first (directory ones, then files), then everything that merges cleanly, but a folder added or deleted
 * with what it holds: its items say it already, as in a diff (`changesListed`); a moved one stays. The
 * directory conflicts decided are no longer in the plan, `cm` dropping each it applies (`DirectoryDecisions` fails a
 * decision it still lists), and stay listed from the decisions. A directory conflict in another repository than the
 * place's (`placeRepository`, unknown at first) is inside a writable xlink.
 */
export function buildMergeItems(
  plan: MergePlan,
  decisions: readonly DirectoryDecision[],
  conflictedFiles: readonly ConflictedFile[],
  placeRepository?: string,
): MergeItem[] {
  return [
    ...[...decisions.map((decision) => decision.conflict), ...plan.directoryConflicts].map((conflict): MergeItem => {
      const xlinkedRepository = xlinkedRepositoryOf(conflict, placeRepository);
      return {
        kind: 'directoryConflict',
        key: `directory:${directoryConflictIdentity(conflict)}`,
        path: withoutRoot(conflict.destination.path),
        conflict,
        ...(xlinkedRepository && { xlinkedRepository }),
      };
    }),
    ...conflictedFiles.map((file): MergeItem => ({ kind: 'fileConflict', key: `file:${file.key}`, path: withoutRoot(file.path), file })),
    ...changesListed(plan.changes),
  ];
}

/** The conflict's repository when it isn't the place's: an xlinked one, inside a writable xlink. */
function xlinkedRepositoryOf(conflict: DirectoryConflict, placeRepository: string | undefined): string | undefined {
  const { repository } = conflict;
  return repository && placeRepository && repositoryKey(repository) !== repositoryKey(placeRepository) ? repository : undefined;
}

/** The merge's changes as items, but a folder added or deleted with what it holds; a moved one, or one whose Unity `.meta` changed alike and rides on its row (`hasMetaAlike`), stays. */
function changesListed(changes: readonly MergeChange[]): MergeItem[] {
  const items = changes.map((change, index): MergeItem & { kind: 'change' } => ({ kind: 'change', key: `change:${index}`, path: withoutRoot(change.path), change }));
  const keepsMeta = hasMetaAlike(items, (item) => item.change.path, (item) => item.change.kind);
  return withoutRepeatedFolders(items, (item) => item.change.path, (item) => item.change.kind === 'moved' || keepsMeta(item));
}

export function needsDecision(item: MergeItem, progress: MergeProgress): boolean {
  if (item.kind === 'directoryConflict') return !directoryResolutionOf(item, progress);
  if (item.kind === 'fileConflict') return !fileStateOf(item, progress).resolution;
  return false;
}

/** The items in the order the list shows them: by group, then by path (as a list, and as a tree, folder by folder). */
export function inListOrder(items: MergeItem[]): MergeItem[] {
  return mergeItemGroups(items).flatMap((group) => group.sorted);
}

/** The directory conflicts in the order the list shows them, decided ones too: what "the next ones" means. */
export function directoryConflictsInListOrder(items: MergeItem[]): DirectoryConflict[] {
  return inListOrder(items).flatMap((item) => (item.kind === 'directoryConflict' ? [item.conflict] : []));
}

/** The first item still waiting for the user, as the list shows them: where the page goes after a run (where it opens is `startingItem`). */
export function firstWaiting(items: MergeItem[], progress: MergeProgress): MergeItem | undefined {
  return inListOrder(items).find((item) => needsDecision(item, progress));
}

/**
 * The item shown by the row keyed `key`: its own row, or a folder's row when the item is that folder. A folder
 * conflict holding another directory conflict (a folder added on both sides, a file in it added on both) is its
 * folder's row in a tree (`layoutPathTree`), with no row of its own: selecting that row is selecting the conflict. The
 * file conflicts under it are in their own group.
 */
export function mergeItemAt(items: MergeItem[], rows: readonly GroupedTreeRow<MergeItem, MergeGroup>[], key: string | null): MergeItem | undefined {
  if (key === null) return undefined;
  const item = items.find((candidate) => candidate.key === key);
  if (item) return item;
  const row = rows.find((candidate) => candidate.key === key);
  return row?.type === 'folder' ? row.item : undefined;
}

/**
 * What a menu over the rows `selected` acts on: what they hold (`underRows`), but a folder conflict's row alone acts on
 * that conflict, so its menu offers its choices (`mergeItemAt`).
 */
export function mergeItemsActedOn(rows: readonly GroupedTreeRow<MergeItem, MergeGroup>[], selected: ReadonlySet<string>, underRows: MergeItem[]): MergeItem[] {
  if (selected.size !== 1) return underRows;
  const row = rows.find((candidate) => selected.has(candidate.key));
  return row?.type === 'folder' && row.item && row.item.kind !== 'change' ? [row.item] : underRows;
}

/**
 * The directory conflicts, then those inside each writable xlink, by repository, then the file conflicts, then the
 * changes that apply cleanly, each in path order as every list of changed files; empty ones left out. Directory
 * conflicts come first: each one decided can move, remove or add file conflicts.
 */
export function mergeItemGroups(items: MergeItem[]): TreeGroup<MergeItem, MergeGroup>[] {
  const byPath = (a: MergeItem, b: MergeItem): number => comparePaths(a.path, b.path);
  const ofKind = (kind: MergeItem['kind']): MergeItem[] => items.filter((item) => item.kind === kind).sort(byPath);
  const xlinkedOf = (item: MergeItem): string | undefined => (item.kind === 'directoryConflict' ? item.xlinkedRepository : undefined);
  const directoryConflicts = ofKind('directoryConflict');
  const xlinkedRepositories = [...new Set(directoryConflicts.flatMap((item) => xlinkedOf(item) ?? []))].sort(comparePaths);
  const groups: TreeGroup<MergeItem, MergeGroup>[] = [
    { key: 'group:directoryConflicts', label: 'Directory conflicts', group: 'directoryConflicts', sorted: directoryConflicts.filter((item) => !xlinkedOf(item)) },
    ...xlinkedRepositories.map((repository) => ({
      key: `group:xlinkedDirectoryConflicts:${repository}`,
      label: `Directory conflicts in ${repositorySpecParts(repository)?.name ?? repository}`,
      group: 'xlinkedDirectoryConflicts' as const,
      sorted: directoryConflicts.filter((item) => xlinkedOf(item) === repository),
    })),
    { key: 'group:fileConflicts', label: 'File conflicts', group: 'fileConflicts', sorted: ofKind('fileConflict') },
    { key: 'group:changes', label: 'Changes to apply', group: 'changes', sorted: ofKind('change') },
  ];
  return groups.filter((group) => group.sorted.length > 0);
}

/**
 * What the merge page's list knows of each item to sort it (`useGroupedFileTree`): its own status. No status groups:
 * its own groups already say what the merge does to each item.
 */
export const MERGE_ITEM_FACTS: GroupedFileListFacts<MergeItem, MergeGroup> = { toneOf: (item) => ownTone(mergeItemTones(item)) };

/**
 * The merge page's view menu offers no grouping: its own groups already say what the merge does to each item. Its items
 * have no dates, so no sort by date either.
 */
export const MERGE_VIEW_OFFER = viewOfferFor(MERGE_ITEM_FACTS, { statusGroups: false });

/** An item's statuses for the filter's chips: what the merge does to it, and "Conflicts" for a conflict. */
export function mergeItemTones(item: MergeItem): readonly StatusTone[] {
  switch (item.kind) {
    case 'directoryConflict':
      return [item.conflict.source.operation, 'conflict'];
    case 'fileConflict':
      return ['changed', 'conflict'];
    case 'change':
      return statusTones(item.change.kind, false);
  }
}

function withoutRoot(path: string): string {
  return path.replace(/^\//, '');
}
