import type { Place } from '@shared/domain/place';
import type { ShelveAwayRequest, ShelvedAway, Shelve } from '@shared/domain/shelve';
import { spec } from '@shared/domain/specs';
import { api } from '../../api/client';
import { navigation } from '../../app/navigation/navigationStore';
import type { PageOf } from '../../app/navigation/pages';
import { viewChangesAction } from '../../app/navigation/viewChangesAction';
import { runOperation, runVoidAction } from '../../app/operations/runOperation';
import { isAffectedByShelveApplied, isAffectedByShelveComment, isAffectedByShelveDeletion, isAffectedByShelvingAway } from '../../app/refresh/refreshScopes';
import { askForComment } from '../../components/EditCommentDialog';
import { workspaceTakesMerges } from '../../components/workspaceTakesMerges';
import { partialWorkspaceWayOut } from '../../components/partialWorkspaceWayOut';
import { pluralize } from '../../lib/text';
import { confirm } from '../../ui/dialog/confirm';
import { toast } from '../../ui/toast/toastStore';
import { writeListedShelveComment } from './cachedShelve';
import { appliedShelveMessage, setAsideComment } from './shelveMessages';

/**
 * Applies a shelve to the workspace as a merge from it, never with `cm shelveset apply` (it would open the external
 * merge tool on conflicts), and deletes it after if asked ("Apply and delete", restoring). Shelves that conflict open
 * the merge view instead, but in a partial workspace, which takes no merge, they're left to apply in a standard one
 * (`workspaceTakesMerges`). `cm` merges only into a workspace without pending changes: it offers to shelve them first.
 * Resolves to whether the shelve was applied.
 */
export async function applyShelve(workspacePath: string, shelveId: number, deleteShelve: boolean): Promise<boolean> {
  const result = await runOperation({
    title: `Applying shelve ${shelveId}`,
    workspacePath,
    run: (operationId) => api.shelves.apply(workspacePath, shelveId, deleteShelve, operationId),
    affects: isAffectedByShelveApplied,
    cancellable: false,
    success: (outcome) => (outcome.kind === 'applied' ? { title: appliedShelveMessage(shelveId, outcome.count, deleteShelve), action: viewChangesAction() } : null),
  });

  switch (result?.kind) {
    case 'applied':
      return true;
    case 'conflicts':
      if (!workspaceTakesMerges(workspacePath)) {
        toast.info(`Shelve ${shelveId} wasn’t applied`, `It needs a merge, which a partial workspace can’t take. ${partialWorkspaceWayOut(workspacePath, 'To apply it here')}`);
        return false;
      }
      navigation.openPage({ kind: 'merge', request: { kind: 'merge', sourceSpec: spec.shelve(shelveId), ...(deleteShelve && { deleteShelve }) } });
      return false;
    case 'pendingChanges':
      return (await shelvePendingChangesFirst(workspacePath, shelveId)) && applyShelve(workspacePath, shelveId, deleteShelve);
    default:
      return false;
  }
}

async function shelvePendingChangesFirst(workspacePath: string, shelveId: number): Promise<boolean> {
  const confirmed = await confirm({
    title: 'Shelve your changes first?',
    message: 'Shelves apply to a workspace without pending changes. Yours go into a new shelve, to apply whenever you like.',
    confirmLabel: 'Shelve and apply',
  });
  return confirmed && (await shelveAway(workspacePath, null, setAsideComment(shelveId))) !== undefined;
}

/**
 * Shelves changes (every pending change when `request` is null) and undoes them: they wait in the shelve, and Undo
 * puts them back at once.
 */
export function shelveAway(workspacePath: string, request: ShelveAwayRequest | null, comment: string): Promise<ShelvedAway | undefined> {
  return runOperation({
    title: request ? `Shelving ${pluralize(request.paths.length, 'change')}` : 'Shelving your changes',
    workspacePath,
    run: (operationId) => api.pendingChanges.shelveAndUndo(workspacePath, request, comment, operationId),
    affects: isAffectedByShelvingAway,
    cancellable: false,
    success: ({ shelveId, count }) => ({
      title: `Shelved ${pluralize(count, 'change')}`,
      detail: `In shelve ${shelveId}`,
      action: { label: 'Undo', run: () => void applyShelve(workspacePath, shelveId, true) },
    }),
  });
}

/** The diff of what a shelve holds. */
export function shelveDiffPage(shelve: Pick<Shelve, 'id'>, focusPath?: string): PageOf<'diff'> {
  return { kind: 'diff', title: `Shelve ${shelve.id}`, target: { kind: 'shelve', shelveId: shelve.id }, focusPath };
}

export function showShelveChanges(shelve: Pick<Shelve, 'id'>, focusPath?: string): void {
  navigation.openPage(shelveDiffPage(shelve, focusPath));
}

export async function editShelveComment(place: Place, shelve: Pick<Shelve, 'id' | 'comment'>): Promise<void> {
  const comment = await askForComment(`shelve ${shelve.id}`, shelve.comment);
  if (comment !== undefined) await saveShelveComment(place, shelve, comment);
}

/**
 * Resolves to whether it saved, so a comment that couldn't be saved stays in its editor. The lists already read take
 * the comment before they're marked stale, so a page showing the shelve from them shows it at once.
 */
export function saveShelveComment(place: Place, shelve: Pick<Shelve, 'id'>, comment: string): Promise<boolean> {
  const save = async (): Promise<void> => {
    await api.shelves.editComment(place, shelve.id, comment);
    writeListedShelveComment(place, shelve.id, comment);
  };
  return runVoidAction(place, "Couldn't update the comment", save, isAffectedByShelveComment);
}

export async function deleteShelve(place: Place, shelveId: number): Promise<boolean> {
  const confirmed = await confirm({
    title: `Delete shelve ${shelveId}?`,
    message: 'The shelved changes will be lost. This cannot be undone.',
    confirmLabel: 'Delete',
    danger: true,
  });
  if (!confirmed) return false;

  const deleted = await runVoidAction(place, "Couldn't delete the shelve", () => api.shelves.delete(place, shelveId), isAffectedByShelveDeletion);
  if (deleted) toast.success(`Deleted shelve ${shelveId}`);
  return deleted;
}
