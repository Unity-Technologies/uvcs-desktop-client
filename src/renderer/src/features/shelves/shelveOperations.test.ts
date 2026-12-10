import { commandFailure, fakeApi } from '../../testing/fakeWindow';
import { describe, expect, it, vi } from 'vitest';

const asked = vi.hoisted(() => ({ comment: undefined as string | undefined, of: [] as string[] }));
vi.mock('../../ui/dialog/confirm', () => import('../../testing/fakeDialogs'));
vi.mock('../../components/EditCommentDialog', () => ({
  askForComment: async (objectName: string) => {
    asked.of.push(objectName);
    return asked.comment;
  },
}));

import { workspacePlace } from '@shared/domain/place';
import type { Shelve, ShelveApplyResult } from '@shared/domain/shelve';
import type { WorkspaceInfo } from '@shared/domain/workspace';
import { queryKeys } from '../../api/queryKeys';
import { queryClient } from '../../app/queryClient';
import { useNavigation } from '../../app/navigation/navigationStore';
import { workspaceInfoQuery } from '../../app/workspace/useWorkspace';
import { answerConfirms, askedDialogs } from '../../testing/fakeDialogs';
import { pressToastAction, shownToasts, watchRefreshes, whereTheWindowIs } from '../../testing/operationOutcome';
import { cachedShelve } from './cachedShelve';
import { applyShelve, deleteShelve, editShelveComment, saveShelveComment, shelveAway } from './shelveOperations';
import { shelveGuidFor } from '@shared/testing/stableIdsFor';

const ws = '/ws';
const PARTIAL_WORKSPACE: WorkspaceInfo = { name: 'ws', path: ws, repository: 'game@local', repositoryName: 'game', server: 'local', selector: { kind: 'branch', name: '/main' }, loadedChangeset: 5, kind: 'partial' };
const confirmTitles = () => askedDialogs().map((dialog) => dialog.title);

/** `shelves.apply` answers each call with the next outcome. */
function applyAnswers(...outcomes: ShelveApplyResult[]): void {
  fakeApi.answer('shelves.apply', () => outcomes.shift());
}

describe('applyShelve', () => {
  it('merges the shelve at once when nothing conflicts, keeping it unless asked to delete it', async () => {
    applyAnswers({ kind: 'applied', count: 3 });

    expect(await applyShelve(ws, 12, false)).toBe(true);

    expect(fakeApi.argsOf('shelves.apply')).toEqual([[ws, 12, false, expect.any(String)]]);
    expect(whereTheWindowIs().pages).toEqual([]);
  });

  it('refreshes the workspace, its locks, the shelve lists and the left changes, not the repository', async () => {
    applyAnswers({ kind: 'applied', count: 3 });
    const refreshed = watchRefreshes(ws);

    await applyShelve(ws, 12, true);

    expect(refreshed()).toEqual(['explorer', 'info', 'leftChanges', 'locks', 'pendingChanges', 'review', 'shelves']);
  });

  it('offers to view the changes, unless Changes is what the window shows', async () => {
    applyAnswers({ kind: 'applied', count: 3 }, { kind: 'applied', count: 1 });
    useNavigation.setState({ view: 'branches' });
    await applyShelve(ws, 12, true);
    expect(shownToasts()).toEqual([{ kind: 'success', title: 'Restored 3 changes from shelve 12', action: 'View changes' }]);

    useNavigation.setState({ view: 'changes' });
    await applyShelve(ws, 13, false);
    expect(shownToasts()[1]).toEqual({ kind: 'success', title: 'Applied 1 change from shelve 13' });
  });

  it('opens the merge view on conflicts, carrying the delete for when it is done', async () => {
    applyAnswers({ kind: 'conflicts' }, { kind: 'conflicts' });

    expect(await applyShelve(ws, 12, true)).toBe(false);
    expect(whereTheWindowIs().pages).toEqual([{ kind: 'merge', request: { kind: 'merge', sourceSpec: 'sh:12', deleteShelve: true } }]);
    expect(shownToasts()).toEqual([]);
  });

  it('says where the shelve can merge when a partial workspace, which takes no merge, conflicts with it', async () => {
    queryClient.setQueryData(workspaceInfoQuery(ws).queryKey, PARTIAL_WORKSPACE);
    applyAnswers({ kind: 'conflicts' });

    expect(await applyShelve(ws, 12, true)).toBe(false);
    expect(whereTheWindowIs().pages).toEqual([]);
    expect(shownToasts()).toEqual([
      {
        kind: 'info',
        title: 'Shelve 12 wasn’t applied',
        detail: 'It needs a merge, which a partial workspace can’t take. To apply it here, download the whole branch: right-click the workspace at the top of the window.',
      },
    ]);
  });

  it('asks before a second shelve in conflict replaces the merge of the first one, and keeps it on Cancel', async () => {
    applyAnswers({ kind: 'conflicts' }, { kind: 'conflicts' });
    const first = { kind: 'merge', request: { kind: 'merge', sourceSpec: 'sh:12' } };
    await applyShelve(ws, 12, false);
    answerConfirms(false);
    await applyShelve(ws, 13, false);
    await Promise.resolve();

    expect(confirmTitles()).toEqual(['Start another merge?']);
    expect(whereTheWindowIs().pages).toEqual([first]);
  });

  it('shelves the pending changes away first when the user agrees, then applies', async () => {
    applyAnswers({ kind: 'pendingChanges' }, { kind: 'applied', count: 2 });
    fakeApi.answer('pendingChanges.shelveAndUndo', () => ({ shelveId: 40, count: 5 }));

    expect(await applyShelve(ws, 12, false)).toBe(true);

    expect(confirmTitles()).toEqual(['Shelve your changes first?']);
    expect(fakeApi.methods()).toEqual(['shelves.apply', 'pendingChanges.shelveAndUndo', 'shelves.apply']);
    expect(fakeApi.argsOf('pendingChanges.shelveAndUndo')).toEqual([[ws, null, 'Set aside to apply shelve 12', expect.any(String)]]);
  });

  it('applies nothing while the user keeps their pending changes', async () => {
    applyAnswers({ kind: 'pendingChanges' });
    answerConfirms(false);

    expect(await applyShelve(ws, 12, false)).toBe(false);

    expect(fakeApi.methods()).toEqual(['shelves.apply']);
  });

  it('applies nothing when setting the pending changes aside fails', async () => {
    applyAnswers({ kind: 'pendingChanges' });
    fakeApi.answer('pendingChanges.shelveAndUndo', () => {
      throw commandFailure('Disk full');
    });

    expect(await applyShelve(ws, 12, false)).toBe(false);

    expect(fakeApi.methods()).toEqual(['shelves.apply', 'pendingChanges.shelveAndUndo']);
    expect(shownToasts()).toEqual([{ kind: 'error', title: 'Shelving your changes failed', detail: 'Disk full' }]);
  });

  it('reports a failed apply', async () => {
    fakeApi.answer('shelves.apply', () => {
      throw commandFailure('The shelve does not exist');
    });

    expect(await applyShelve(ws, 12, false)).toBe(false);

    expect(shownToasts()).toEqual([{ kind: 'error', title: 'Applying shelve 12 failed', detail: 'The shelve does not exist' }]);
  });
});

describe('shelveAway', () => {
  it('shelves and undoes the changes, refreshing the shelves and the workspace, and says where they went', async () => {
    fakeApi.answer('pendingChanges.shelveAndUndo', () => ({ shelveId: 40, count: 2 }));
    const refreshed = watchRefreshes(ws);

    expect(await shelveAway(ws, { paths: ['a.txt', 'b.txt'], targets: ['a.txt', 'b.txt'] }, 'Spike')).toEqual({ shelveId: 40, count: 2 });

    expect(fakeApi.argsOf('pendingChanges.shelveAndUndo')).toEqual([[ws, { paths: ['a.txt', 'b.txt'], targets: ['a.txt', 'b.txt'] }, 'Spike', expect.any(String)]]);
    expect(shownToasts()).toEqual([{ kind: 'success', title: 'Shelved 2 changes', detail: 'In shelve 40', action: 'Undo' }]);
    expect(refreshed()).toEqual(['explorer', 'info', 'pendingChanges', 'review', 'shelves']);
  });

  it('puts the changes back on Undo: applies the shelve and deletes it', async () => {
    fakeApi.answer('pendingChanges.shelveAndUndo', () => ({ shelveId: 40, count: 2 }));
    const applied = new Promise<unknown[]>((resolve) =>
      fakeApi.answer('shelves.apply', (...args: unknown[]) => {
        resolve(args);
        return { kind: 'applied', count: 2 };
      }),
    );
    await shelveAway(ws, { paths: ['a.txt', 'b.txt'], targets: ['a.txt', 'b.txt'] }, 'Spike');

    pressToastAction('Shelved 2 changes');

    expect(await applied).toEqual([ws, 40, true, expect.any(String)]);
  });
});

describe('deleteShelve', () => {
  it('deletes the shelve once confirmed, and says so', async () => {
    fakeApi.answer('shelves.delete', () => undefined);

    expect(await deleteShelve(workspacePlace(ws), 12)).toBe(true);

    expect(confirmTitles()).toEqual(['Delete shelve 12?']);
    expect(fakeApi.argsOf('shelves.delete')).toEqual([[workspacePlace(ws), 12]]);
    expect(shownToasts()).toEqual([{ kind: 'success', title: 'Deleted shelve 12' }]);
  });

  it('refreshes only the shelve lists and the left changes, which offer shelves back', async () => {
    fakeApi.answer('shelves.delete', () => undefined);
    const refreshed = watchRefreshes(ws);

    await deleteShelve(workspacePlace(ws), 12);

    expect(refreshed()).toEqual(['leftChanges', 'shelves']);
  });

  it('deletes nothing unless confirmed', async () => {
    answerConfirms(false);

    expect(await deleteShelve(workspacePlace(ws), 12)).toBe(false);

    expect(fakeApi.methods()).toEqual([]);
  });

  it('tells a failed delete, so a page showing the shelve stays', async () => {
    fakeApi.answer('shelves.delete', () => {
      throw commandFailure('Access denied');
    });

    expect(await deleteShelve(workspacePlace(ws), 12)).toBe(false);

    expect(shownToasts()).toEqual([{ kind: 'error', title: "Couldn't delete the shelve", detail: 'Access denied' }]);
  });
});

describe('editShelveComment', () => {
  const shelve = { id: 12, comment: 'Old comment' };

  it('saves the comment asked for and refreshes only what shows it: the shelve lists and the top bar', async () => {
    asked.comment = 'Spike the new HUD\n\nWith the radar';
    fakeApi.answer('shelves.editComment', () => undefined);
    const refreshed = watchRefreshes(ws);

    await editShelveComment(workspacePlace(ws), shelve);

    expect(asked.of.at(-1)).toBe('shelve 12');
    expect(fakeApi.argsOf('shelves.editComment')).toEqual([[workspacePlace(ws), 12, 'Spike the new HUD\n\nWith the radar']]);
    expect(refreshed()).toEqual(['shelves', 'workingObjectComment']);
  });

  it('saves nothing when the comment editor is cancelled', async () => {
    asked.comment = undefined;

    await editShelveComment(workspacePlace(ws), shelve);

    expect(fakeApi.argsOf('shelves.editComment')).toEqual([]);
  });

  it('tells whether a comment was saved, so an unsaved one stays in its editor', async () => {
    fakeApi.answer('shelves.editComment', () => {
      throw commandFailure("You don't have permissions for operation chgcomment.");
    });
    expect(await saveShelveComment(workspacePlace(ws), shelve, 'New comment')).toBe(false);
    expect(shownToasts()).toEqual([expect.objectContaining({ kind: 'error', title: "Couldn't update the comment" })]);

    fakeApi.answer('shelves.editComment', () => undefined);
    expect(await saveShelveComment(workspacePlace(ws), shelve, 'New comment')).toBe(true);
  });

  it("shows the saved comment at once wherever the shelve is read from a list, as its diff's header and menu do", async () => {
    const listed = (id: number, comment: string): Shelve => ({ id, guid: shelveGuidFor(id), comment, owner: 'ana', date: '', parentChangeset: 1, repository: 'game@local' });
    queryClient.setQueryData(queryKeys.inWorkspace(ws, 'shelves', { owners: ['me'] }), [listed(12, 'Old comment'), listed(13, 'Other')]);
    queryClient.setQueryData(queryKeys.inWorkspace(ws, 'shelves', 'handedOver', 12), [listed(12, 'Old comment')]);
    fakeApi.answer('shelves.editComment', () => undefined);

    await saveShelveComment(workspacePlace(ws), shelve, 'Spike the new HUD');

    expect(cachedShelve(workspacePlace(ws), 12)?.comment).toBe('Spike the new HUD');
    expect(queryClient.getQueryData<Shelve[]>(queryKeys.inWorkspace(ws, 'shelves', 'handedOver', 12))?.[0]?.comment).toBe('Spike the new HUD');
    expect(cachedShelve(workspacePlace(ws), 13)?.comment).toBe('Other');
  });

  it('keeps the listed comment when the save fails', async () => {
    queryClient.setQueryData(queryKeys.inWorkspace(ws, 'shelves', {}), [{ id: 12, guid: shelveGuidFor(12), comment: 'Old comment', owner: 'ana', date: '', parentChangeset: 1, repository: 'game@local' }]);
    fakeApi.answer('shelves.editComment', () => {
      throw commandFailure('offline');
    });

    await saveShelveComment(workspacePlace(ws), shelve, 'Spike the new HUD');

    expect(cachedShelve(workspacePlace(ws), 12)?.comment).toBe('Old comment');
  });
});
