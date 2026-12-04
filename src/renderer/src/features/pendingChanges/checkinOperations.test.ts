import { commandFailure, fakeApi, signInFailure } from '../../testing/fakeWindow';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const dialogs = vi.hoisted(() => ({
  catchUp: undefined as 'updateAndCheckin' | 'review' | undefined,
  asked: [] as unknown[],
}));
vi.mock('./CheckinRejectedDialog', () => ({
  askCatchUpForCheckin: async (request: unknown) => {
    dialogs.asked.push(request);
    return dialogs.catchUp;
  },
}));
vi.mock('../../ui/dialog/prompt', () => import('../../testing/fakeDialogs'));
vi.mock('../../ui/dialog/confirm', () => import('../../testing/fakeDialogs'));

import type { BranchIncomingChanges } from '@shared/domain/incoming';
import type { CheckinResult, PendingChange } from '@shared/domain/pendingChanges';
import { recentCommentsFor, withRecentComment } from '@shared/domain/recentComments';
import { DEFAULT_SETTINGS, type AppSettings } from '@shared/domain/settings';
import { repositoryKey } from '@shared/domain/repository';
import type { RepositoryGuid } from '@shared/domain/stableIds';
import { repositoryGuidFor } from '@shared/testing/stableIdsFor';
import type { WorkspaceInfo } from '@shared/domain/workspace';
import { queryKeys } from '../../api/queryKeys';
import { queryClient } from '../../app/queryClient';
import { workspaceInfoQuery } from '../../app/workspace/useWorkspace';
import { splitRepositorySpec } from '../../lib/servers';
import { answerConfirms, answerPrompts, askedDialogs } from '../../testing/fakeDialogs';
import { pressToastAction, shownToasts, watchRefreshes, whereTheWindowIs } from '../../testing/operationOutcome';
import { offerRefusedAgain } from '../../app/signIn/refusedOperation';
import { workspacePlace } from '@shared/domain/place';
import { useCommandLogStore } from '../../app/shell/commandLogStore';
import { useCheckinAfterUpdateStore } from './checkinAfterUpdate';
import { checkinDraftOf, useCheckinDraftStore } from './checkinDraftStore';
import { checkinFromPanel, type PanelCheckin } from './submitCheckinPanel';
import { checkinChanges, shelveChanges } from './checkinOperations';
import { useSuccessMomentStore } from './successMoment';

const ws = '/ws';
const GAME = repositoryGuidFor(1);
const ART = repositoryGuidFor(2);
/** Each repository's GUID by its spec's key, as the main process answers it (`repositories.guidOf`). */
const GUIDS: Record<string, RepositoryGuid> = { 'game@local': GAME, 'racer@local': GAME, 'art@local': ART };
const REJECTED = "MERGE_NEEDED A merge is needed from changeset 'cs:43@rep:game@repserver:local' to changeset 'cs:41@rep:game@repserver:local' in order to checkin.";

const change = (path: string, kinds: PendingChange['kinds'] = ['checkedOut', 'changed']): PendingChange => ({ path, kinds, itemType: 'file', size: 1, lastModified: '' });
/** Changes checked in by their own paths, as `checkinPathsOf` gives files. */
const sending = (changes: PendingChange[]) => ({ changes, paths: changes.map((sent) => sent.path), addsPrivate: false });
const shelving = (changes: PendingChange[]) => ({ changes, paths: changes.map((sent) => sent.path) });
const created = (changesetId: number): CheckinResult => ({ kind: 'created', changesetId, branch: '/main' });

function incoming(overrides: Partial<BranchIncomingChanges> = {}): BranchIncomingChanges {
  return {
    branch: '/main',
    loadedChangeset: 41,
    headChangeset: 43,
    changesetCount: 1,
    countCapped: false,
    moreChangesets: false,
    authors: ['bob'],
    changesets: [{ id: 43, guid: 'g', branch: '/main', comment: 'Fix', owner: 'bob', date: '', parent: 41, repository: 'game@local' }],
    files: [{ status: 'changed', path: 'src/other.ts', itemType: 'file', baseRevisionId: 1, revisionId: 2, repository: 'game@local' }],
    conflicts: [],
    blockedPaths: [],
    ...overrides,
  };
}

/** The server answers checkins in turn: a rejection is a failed `cm checkin` naming where the branch head went. */
function answerCheckins(...answers: (CheckinResult | 'rejected')[]): void {
  fakeApi.answer('pendingChanges.checkin', () => {
    const answer = answers.shift();
    if (answer === 'rejected') throw commandFailure(REJECTED, 'cm checkin');
    if (!answer) throw new Error('No more checkins expected');
    return answer;
  });
}

/** The settings the window shows, and the main process's store, which remembers each comment in what it holds. */
let settings: AppSettings;
function answerSettings(overrides: Partial<AppSettings> = {}): void {
  settings = { ...DEFAULT_SETTINGS, ...overrides };
  queryClient.setQueryData(queryKeys.settings, settings);
  fakeApi.answer('settings.rememberRecentComment', (repository: RepositoryGuid, comment: string) => (settings = { ...settings, ...withRecentComment(settings, repository, comment) }));
  fakeApi.answer('repositories.guidOf', (repository: string) => GUIDS[repositoryKey(repository)] ?? null);
}

/** The repository each workspace works on, as Changes has already read it in the workspace's info (`cm wi`). */
function knowRepositories(repositories: Record<string, string>): void {
  for (const [path, repository] of Object.entries(repositories)) {
    const { name: repositoryName, server } = splitRepositorySpec(repository);
    const info: WorkspaceInfo = { name: 'ws', path, repository, repositoryName, server, selector: { kind: 'branch', name: '/main' }, loadedChangeset: 41 };
    queryClient.setQueryData(workspaceInfoQuery(path).queryKey, info);
  }
}

beforeEach(() => {
  dialogs.catchUp = undefined;
  dialogs.asked = [];
  useCheckinAfterUpdateStore.setState({ rejected: {} });
  useSuccessMomentStore.setState({ moments: {} });
  queryClient.clear();
  knowRepositories({ [ws]: 'game@local' });
});

describe('checkinChanges', () => {
  it('checks in the paths with the comment, celebrates the changeset and remembers the comment', async () => {
    answerCheckins(created(44));
    answerSettings();

    expect(await checkinChanges({ workspacePath: ws, ...sending([change('src/a.ts'), change('src/b.ts')]), comment: 'Add login\n\nDetails' })).toBe(true);

    expect(fakeApi.argsOf('pendingChanges.checkin')[0]!.slice(0, 2)).toEqual([ws, { paths: ['src/a.ts', 'src/b.ts'], comment: 'Add login\n\nDetails', addsPrivate: false }]);
    expect(shownToasts()).toEqual([{ kind: 'success', title: 'Checked in cs:44 on main', action: 'View' }]);
    expect(useSuccessMomentStore.getState().moments[ws]).toMatchObject({ verb: 'Checked in', changesetId: 44, detail: 'Add login' });
    expect(recentCommentsFor(settings, GAME)).toEqual(['Add login\n\nDetails']);
  });

  it('shows no toast when told to be quiet: the empty Changes tells it', async () => {
    answerCheckins(created(44));
    answerSettings();

    await checkinChanges({ workspacePath: ws, ...sending([change('a.ts')]), comment: 'x', quiet: true });

    expect(shownToasts()).toEqual([]);
  });

  it('says it checked in but applied no change request when one the comment names had none pending, quiet or not, and refreshes the reviews', async () => {
    answerCheckins({ kind: 'created', changesetId: 44, branch: '/main', changeRequestsNotApplied: { requests: ['deadbeef'], logEntryId: 7 } });
    answerSettings();
    const refreshed = watchRefreshes(ws);

    expect(await checkinChanges({ workspacePath: ws, ...sending([change('a.ts')]), comment: 'Fix [apply-change:deadbeef]', quiet: true })).toBe(true);

    expect(shownToasts()).toEqual([
      { kind: 'info', title: 'Checked in cs:44 on main', detail: 'No change request was applied: deadbeef is applied already, or no review has it open.', action: 'View' },
    ]);
    expect(refreshed()).toContain('codeReviews');
    expect(useCommandLogStore.getState().handledIds.has(7)).toBe(true);
  });

  it("remembers the comment for the workspace's repository, offered in its other workspaces and not in other repositories", async () => {
    answerCheckins(created(44), created(45));
    answerSettings({ recentComments: ['Older comment'] });
    knowRepositories({ [ws]: 'game@local', '/game-2': 'Game@local' });

    await checkinChanges({ workspacePath: ws, ...sending([change('a.ts')]), comment: '  Fix cs:4207 ' });
    await checkinChanges({ workspacePath: '/game-2', ...sending([change('a.ts')]), comment: 'Merge br:/main/task' });

    expect(recentCommentsFor(settings, GAME)).toEqual(['Merge br:/main/task', 'Fix cs:4207']);
    expect(recentCommentsFor(settings, ART)).toEqual(['Older comment']);
    expect(settings.recentComments).toEqual(['Older comment']);
    expect(fakeApi.argsOf('repositories.guidOf')).toHaveLength(1);
  });

  it('keeps offering the comments once the repository is renamed anywhere, as they are kept by its GUID', async () => {
    answerCheckins(created(44), created(45));
    answerSettings();

    await checkinChanges({ workspacePath: ws, ...sending([change('a.ts')]), comment: 'Fix cs:4207' });
    knowRepositories({ [ws]: 'racer@local' });
    await checkinChanges({ workspacePath: ws, ...sending([change('a.ts')]), comment: 'Merge br:/main/task' });

    expect(recentCommentsFor(settings, GAME)).toEqual(['Merge br:/main/task', 'Fix cs:4207']);
  });

  it('still reports the changeset when the repository’s GUID can’t be read, and says the comment wasn’t saved', async () => {
    answerCheckins(created(44));
    answerSettings();
    fakeApi.answer('repositories.guidOf', () => {
      throw new Error('Unable to connect to local');
    });

    expect(await checkinChanges({ workspacePath: ws, ...sending([change('a.ts')]), comment: 'x', quiet: true })).toBe(true);

    expect(shownToasts()).toEqual([{ kind: 'error', title: "Couldn't add this comment to Recent comments", detail: 'Unable to connect to local' }]);
    expect(fakeApi.argsOf('settings.rememberRecentComment')).toEqual([]);
  });

  it('still reports the changeset when the store cannot remember the comment, and says so', async () => {
    answerCheckins(created(44));
    answerSettings();
    fakeApi.answer('settings.rememberRecentComment', () => {
      throw new Error('The settings file is read-only');
    });

    expect(await checkinChanges({ workspacePath: ws, ...sending([change('a.ts')]), comment: 'x', quiet: true })).toBe(true);

    expect(shownToasts()).toEqual([{ kind: 'error', title: "Couldn't add this comment to Recent comments", detail: 'The settings file is read-only' }]);
  });

  it('remembers no empty comment', async () => {
    answerCheckins(created(44));

    await checkinChanges({ workspacePath: ws, ...sending([change('a.ts')]), comment: '  ' });

    expect(fakeApi.methods()).toEqual(['pendingChanges.checkin']);
  });

  it("remembers nothing, and still reports the changeset, when the workspace's repository can't be read", async () => {
    answerCheckins(created(44));
    answerSettings();
    queryClient.removeQueries({ queryKey: workspaceInfoQuery(ws).queryKey });
    fakeApi.answer('workspaces.info', () => {
      throw new Error('Not on workspace');
    });

    expect(await checkinChanges({ workspacePath: ws, ...sending([change('a.ts')]), comment: 'x', quiet: true })).toBe(true);

    expect(fakeApi.methods()).toEqual(['pendingChanges.checkin', 'workspaces.info']);
    expect(settings.recentCommentsByRepository).toEqual({});
  });

  it("leaves out of the recent comments one the app wrote for a single use", async () => {
    answerCheckins(created(44));
    answerSettings();

    expect(await checkinChanges({ workspacePath: ws, ...sending([change('src/a.ts')]), comment: 'Apply suggestion from Ana', remembersComment: false })).toBe(true);
    expect(fakeApi.methods()).toEqual(['pendingChanges.checkin']);
  });

  it('refreshes what a checkin changes, not the objects checkins leave alone', async () => {
    answerCheckins(created(44));
    answerSettings();
    const refreshed = watchRefreshes(ws);

    await checkinChanges({ workspacePath: ws, ...sending([change('a.ts')]), comment: 'x' });

    expect(refreshed()).toEqual(['annotate', 'branchExplorer', 'branches', 'changesets', 'explorer', 'history', 'incoming', 'info', 'locks', 'pendingChanges', 'review', 'workingObjectComment']);
  });

  it('says "Nothing to check in" when only checkouts without edits went in, and keeps the comment for a real one', async () => {
    answerCheckins({ kind: 'noChanges' });

    const checkedIn = await checkinChanges({ workspacePath: ws, ...sending([change('a.ts', ['checkedOut']), change('b.ts', ['checkedOut'])]), comment: 'x' });

    expect(checkedIn).toBe(false);
    expect(shownToasts()).toEqual([{ kind: 'info', title: 'Nothing to check in', detail: 'Released 2 checkouts without edits.' }]);
    expect(useSuccessMomentStore.getState().moments[ws]).toBeUndefined();
    expect(fakeApi.methods()).toEqual(['pendingChanges.checkin']);
  });

  it('fails when changes with content went in and no changeset came out', async () => {
    answerCheckins({ kind: 'noChanges' });

    expect(await checkinChanges({ workspacePath: ws, ...sending([change('a.ts')]), comment: 'x' })).toBe(false);

    expect(shownToasts()).toEqual([{ kind: 'error', title: 'Checking in 1 change failed', detail: 'The checkin finished but no changeset was created.' }]);
  });

  it('reports any other failure as an error, without asking to catch up', async () => {
    fakeApi.answer('pendingChanges.checkin', () => {
      throw commandFailure('The item is locked by ana');
    });

    expect(await checkinChanges({ workspacePath: ws, ...sending([change('a.ts')]), comment: 'x' })).toBe(false);

    expect(shownToasts()).toEqual([{ kind: 'error', title: 'Checking in 1 change failed', detail: 'The item is locked by ana' }]);
    expect(dialogs.asked).toEqual([]);
  });
});

describe('checkinChanges after the branch moved on (rejected by cm)', () => {
  it('asks, then updates and checks in again the same files with the same comment', async () => {
    answerCheckins('rejected', created(44));
    answerSettings();
    fakeApi.answer('merge.incomingChanges', () => incoming());
    fakeApi.answer('workspaces.update', () => ({ notUpdated: [] }));
    dialogs.catchUp = 'updateAndCheckin';

    expect(await checkinChanges({ workspacePath: ws, ...sending([change('src/a.ts')]), comment: 'Mine' })).toBe(true);

    expect(dialogs.asked).toEqual([{ incoming: incoming(), overlapping: [], needsReview: false, rejected: true }]);
    expect(fakeApi.methods()).toEqual(['pendingChanges.checkin', 'merge.incomingChanges', 'workspaces.update', 'pendingChanges.checkin', 'repositories.guidOf', 'settings.rememberRecentComment']);
    const [first, second] = fakeApi.argsOf('pendingChanges.checkin');
    expect(second![1]).toEqual(first![1]);
    expect(shownToasts().some((toast) => toast.kind === 'error')).toBe(false);
  });

  it('asks for review when what came in touches the same files', async () => {
    answerCheckins('rejected');
    fakeApi.answer('merge.incomingChanges', () => incoming({ files: [{ status: 'changed', path: 'src/a.ts', itemType: 'file', baseRevisionId: 1, revisionId: 2, repository: 'game@local' }] }));

    await checkinChanges({ workspacePath: ws, ...sending([change('src/a.ts')]), comment: 'x' });

    expect(dialogs.asked).toMatchObject([{ overlapping: ['src/a.ts'], needsReview: true, rejected: true }]);
  });

  it('on review, goes to Incoming and remembers where the workspace was, so Changes offers the checkin after updating', async () => {
    answerCheckins('rejected');
    fakeApi.answer('merge.incomingChanges', () => incoming({ loadedChangeset: 40 }));
    dialogs.catchUp = 'review';

    expect(await checkinChanges({ workspacePath: ws, ...sending([change('src/a.ts')]), comment: 'x' })).toBe(false);

    expect(whereTheWindowIs().view).toBe('incoming');
    // Where cm said the workspace was when it refused, not where the incoming check read it later.
    expect(useCheckinAfterUpdateStore.getState().rejected[ws]).toEqual({ branch: '/main', loadedChangeset: 41 });
    expect(fakeApi.methods()).not.toContain('workspaces.update');
  });

  it('does nothing more when the dialog is cancelled', async () => {
    answerCheckins('rejected');
    fakeApi.answer('merge.incomingChanges', () => incoming());

    expect(await checkinChanges({ workspacePath: ws, ...sending([change('src/a.ts')]), comment: 'x' })).toBe(false);

    expect(fakeApi.methods()).toEqual(['pendingChanges.checkin', 'merge.incomingChanges']);
    expect(whereTheWindowIs().view).toBe('changes');
  });

  it('checks in no more when the update fails', async () => {
    answerCheckins('rejected');
    fakeApi.answer('merge.incomingChanges', () => incoming());
    fakeApi.answer('workspaces.update', () => {
      throw new Error('disk full');
    });
    dialogs.catchUp = 'updateAndCheckin';

    expect(await checkinChanges({ workspacePath: ws, ...sending([change('src/a.ts')]), comment: 'x' })).toBe(false);

    expect(fakeApi.argsOf('pendingChanges.checkin')).toHaveLength(1);
  });

  it('shows no error toast for the rejection itself: the dialog explains it', async () => {
    answerCheckins('rejected');
    fakeApi.answer('merge.incomingChanges', () => incoming());

    await checkinChanges({ workspacePath: ws, ...sending([change('src/a.ts')]), comment: 'x' });

    expect(shownToasts()).toEqual([]);
  });
});

describe('checkinChanges with "Update & check in" (updateFirst)', () => {
  it('updates and checks in without asking when nothing overlaps', async () => {
    answerCheckins(created(44));
    answerSettings();
    fakeApi.answer('merge.incomingChanges', () => incoming());
    fakeApi.answer('workspaces.update', () => ({ notUpdated: [] }));

    expect(await checkinChanges({ workspacePath: ws, ...sending([change('src/a.ts')]), comment: 'x', updateFirst: true })).toBe(true);

    expect(dialogs.asked).toEqual([]);
    expect(fakeApi.methods().slice(0, 3)).toEqual(['merge.incomingChanges', 'workspaces.update', 'pendingChanges.checkin']);
  });

  it('asks first when updating needs a decision: conflicts or blocked files', async () => {
    fakeApi.answer('merge.incomingChanges', () => incoming({ blockedPaths: ['src/moved.ts'] }));

    await checkinChanges({ workspacePath: ws, ...sending([change('src/a.ts')]), comment: 'x', updateFirst: true });

    expect(dialogs.asked).toMatchObject([{ needsReview: true, rejected: false }]);
    expect(fakeApi.methods()).toEqual(['merge.incomingChanges']);
  });

  it('checks in right away when the workspace was updated meanwhile', async () => {
    answerCheckins(created(44));
    answerSettings();
    fakeApi.answer('merge.incomingChanges', () => incoming({ changesets: [], changesetCount: 0 }));

    expect(await checkinChanges({ workspacePath: ws, ...sending([change('src/a.ts')]), comment: 'x', updateFirst: true })).toBe(true);

    expect(dialogs.asked).toEqual([]);
    expect(fakeApi.methods()).not.toContain('workspaces.update');
  });

  it('on review, remembers where the incoming check found the workspace', async () => {
    fakeApi.answer('merge.incomingChanges', () => incoming({ files: [{ status: 'deleted', path: 'src', itemType: 'directory', baseRevisionId: 1, revisionId: -1, repository: 'game@local' }] }));
    dialogs.catchUp = 'review';

    await checkinChanges({ workspacePath: ws, ...sending([change('src/a.ts')]), comment: 'x', updateFirst: true });

    expect(useCheckinAfterUpdateStore.getState().rejected[ws]).toEqual({ branch: '/main', loadedChangeset: 41 });
  });

  it('checks in nothing when the incoming changes cannot be read', async () => {
    fakeApi.answer('merge.incomingChanges', () => {
      throw new Error('offline');
    });

    expect(await checkinChanges({ workspacePath: ws, ...sending([change('src/a.ts')]), comment: 'x', updateFirst: true })).toBe(false);

    expect(shownToasts()).toEqual([{ kind: 'error', title: "Couldn't check what came in", detail: 'offline' }]);
  });

  it('forgets an earlier rejection once a checkin went in', async () => {
    useCheckinAfterUpdateStore.getState().remember(ws, { branch: '/main', loadedChangeset: 30 });
    answerCheckins(created(44));
    answerSettings();

    await checkinChanges({ workspacePath: ws, ...sending([change('a.ts')]), comment: 'x' });

    expect(useCheckinAfterUpdateStore.getState().rejected[ws]).toBeUndefined();
  });

  it("offers the whole check-in again when the read of what came in is refused for a sign-in, never just that read", async () => {
    queryClient.setQueryData(workspaceInfoQuery(ws).queryKey, { server: 'local', repository: 'game@local' } as WorkspaceInfo);
    fakeApi.answer('merge.incomingChanges', () => {
      throw signInFailure('local');
    });
    const again = vi.fn();

    expect(await checkinChanges({ workspacePath: ws, ...sending([change('src/a.ts')]), comment: 'x', updateFirst: true, again })).toBe(false);
    expect(shownToasts()).toEqual([]);
    offerRefusedAgain('local', workspacePlace(ws));
    pressToastAction('Signed in to the server on this computer');

    expect(again).toHaveBeenCalledTimes(1);
  });
});

/** A check-in from the Changes panel of `changes`, all of what's pending, with the draft's comment. */
function panelCheckin(changes: PendingChange[]): PanelCheckin {
  return { workspacePath: ws, included: changes, hiddenIncludedCount: 0, allChanges: changes, behind: false, bulkPrivate: null, warnOnEmptyComment: false };
}

describe('checkinChanges from a workspace that has downloaded nothing', () => {
  // A new repository: someone else checked in cs:1 while this workspace still sits at cs:0 with files of its own.
  const nothingDownloaded = { branch: '/main', nothingDownloaded: true, headChangeset: 1 } as const;

  it('with "Update & check in", brings the whole branch, then checks in the same files, asking nothing', async () => {
    answerCheckins(created(2));
    answerSettings();
    fakeApi.answer('merge.incomingChanges', () => nothingDownloaded);
    fakeApi.answer('workspaces.update', () => ({ notUpdated: [] }));

    expect(await checkinChanges({ workspacePath: ws, ...sending([change('Assets/New.cs', ['added'])]), comment: 'x', updateFirst: true })).toBe(true);

    expect(dialogs.asked).toEqual([]);
    expect(fakeApi.methods().slice(0, 3)).toEqual(['merge.incomingChanges', 'workspaces.update', 'pendingChanges.checkin']);
    expect(shownToasts().map((toast) => toast.title)).toContain('Updated to cs:1');
    expect(whereTheWindowIs().view).toBe('changes');
  });

  it('refused by cm, asks to update first, then updates and checks in from the panel, clearing its comment', async () => {
    answerCheckins('rejected', created(2));
    answerSettings();
    fakeApi.answer('merge.incomingChanges', () => nothingDownloaded);
    fakeApi.answer('workspaces.update', () => ({ notUpdated: [] }));
    useCheckinDraftStore.getState().setMessage(ws, { summary: 'Add the menu', description: '' });
    answerConfirms(true);

    expect(await checkinFromPanel(panelCheckin([change('Assets/New.cs', ['added'])]))).toBe('checkedIn');

    expect(askedDialogs()).toEqual([{ kind: 'confirm', title: 'Update before checking in' }]);
    expect(fakeApi.methods().slice(0, 4)).toEqual(['pendingChanges.checkin', 'merge.incomingChanges', 'workspaces.update', 'pendingChanges.checkin']);
    expect(checkinDraftOf(ws)).toMatchObject({ summary: '' });
    expect(whereTheWindowIs().view).toBe('changes');
  });

  it('refused by cm, does nothing more when the user declines to update first, keeping the comment', async () => {
    answerCheckins('rejected');
    fakeApi.answer('merge.incomingChanges', () => nothingDownloaded);
    useCheckinDraftStore.getState().setMessage(ws, { summary: 'Add the menu', description: '' });
    answerConfirms(false);

    expect(await checkinFromPanel(panelCheckin([change('Assets/New.cs', ['added'])]))).toBe('notCheckedIn');

    expect(fakeApi.methods()).toEqual(['pendingChanges.checkin', 'merge.incomingChanges']);
    expect(checkinDraftOf(ws)).toMatchObject({ summary: 'Add the menu' });
    expect(shownToasts()).toEqual([]);
  });

  it('checks in nothing when its first update fails', async () => {
    answerCheckins();
    fakeApi.answer('merge.incomingChanges', () => nothingDownloaded);
    fakeApi.answer('workspaces.update', () => {
      throw new Error('disk full');
    });

    expect(await checkinChanges({ workspacePath: ws, ...sending([change('Assets/New.cs', ['added'])]), comment: 'x', updateFirst: true })).toBe(false);

    expect(fakeApi.argsOf('pendingChanges.checkin')).toHaveLength(0);
  });
});

describe('shelveChanges', () => {
  it('shelves away (and undoes) by default, refreshing the shelves and the workspace', async () => {
    fakeApi.answer('pendingChanges.shelveAndUndo', () => ({ shelveId: 7, count: 2 }));
    const refreshed = watchRefreshes(ws);

    expect(await shelveChanges({ workspacePath: ws, ...shelving([change('a.ts'), change('b.ts')]), comment: ' WIP ', keep: false })).toBe(true);

    expect(fakeApi.argsOf('pendingChanges.shelveAndUndo')[0]!.slice(0, 3)).toEqual([ws, { paths: ['a.ts', 'b.ts'], targets: ['a.ts', 'b.ts'] }, 'WIP']);
    expect(refreshed()).toEqual(['explorer', 'info', 'pendingChanges', 'review', 'shelves']);
  });

  it('keeps the changes in the workspace when asked, refreshing only the shelves', async () => {
    fakeApi.answer('pendingChanges.shelve', () => 8);
    const refreshed = watchRefreshes(ws);

    expect(await shelveChanges({ workspacePath: ws, ...shelving([change('a.ts')]), comment: 'WIP', keep: true })).toBe(true);

    expect(shownToasts()).toEqual([{ kind: 'success', title: 'Shelved as shelve 8', detail: 'Your changes are still in the workspace.' }]);
    expect(refreshed()).toEqual(['shelves']);
  });

  it('asks for a comment when there is none, and shelves nothing without one', async () => {
    expect(await shelveChanges({ workspacePath: ws, ...shelving([change('a.ts')]), comment: '', keep: true })).toBe(false);
    expect(fakeApi.methods()).toEqual([]);

    answerPrompts('Typed');
    fakeApi.answer('pendingChanges.shelve', () => 9);
    await shelveChanges({ workspacePath: ws, ...shelving([change('a.ts')]), comment: '', keep: true });
    expect(fakeApi.argsOf('pendingChanges.shelve')[0]![2]).toBe('Typed');
  });

  it('tells a failed shelve apart from a created one', async () => {
    fakeApi.answer('pendingChanges.shelve', () => {
      throw new Error('no space');
    });

    expect(await shelveChanges({ workspacePath: ws, ...shelving([change('a.ts')]), comment: 'WIP', keep: true })).toBe(false);
  });
});

