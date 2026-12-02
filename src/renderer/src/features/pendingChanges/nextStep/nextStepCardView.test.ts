// The merge words come with the menu's (`MENU_WORDS`), whose module reads the platform from the window.
import '../../../testing/fakeWindow';
import { describe, expect, it } from 'vitest';
import type { BranchIncoming, IncomingSummary } from '@shared/domain/incoming';
import type { MergeRequestReview } from '../../codeReviews/mergeRequestState';
import type { MyShelve } from '../../shelves/myShelves';
import { codeReviewSummary } from '../../../testing/codeReviewSummary';
import { cardOf, holdsBack, taskButtonsOnRow, nextStepCardOf, stacksActions } from './nextStepCardView';

const incoming = (more: Partial<BranchIncoming> = {}): BranchIncoming =>
  ({ branch: '/main', loadedChangeset: 50, headChangeset: 53, changesetCount: 3, countCapped: false, authors: ['ana.ruiz', 'luis', 'eva', 'tom'], ...more });

const request = (status: MergeRequestReview['status'], state: 'Open' | 'Draft' = 'Open'): MergeRequestReview =>
  ({
    ...codeReviewSummary({ id: 12, title: 'Login screen\n\nWith the new layout', status, reviewers: [{ name: 'ana', status: 'Under review' }, { name: 'luis', status: 'Reviewed' }] }),
    mergeRequest: { state, destination: '/main' },
  }) as MergeRequestReview;

const taskBranch = { name: '/main/scm1009594', parent: '/main' };

describe('nextStepCardOf, what the next step card says', () => {
  it('counts what came in on the branch, with who checked it in', () => {
    expect(nextStepCardOf({ kind: 'incoming', incoming: incoming() })).toMatchObject({
      icon: 'incoming',
      title: '3 new changesets on main',
      detail: 'From Ana Ruiz, Luis and 2 others',
      people: ['ana.ruiz', 'luis', 'eva'],
      actions: [{ id: 'update', label: 'Update', primary: true }],
      dismissible: false,
    });
  });

  it('says a capped count is at least that many, and stays plain with no authors', () => {
    const card = nextStepCardOf({ kind: 'incoming', incoming: incoming({ changesetCount: 100, countCapped: true, authors: [] }) });
    expect(card).toMatchObject({ title: '100+ new changesets on main', detail: 'Update to bring them into your workspace.', people: [] });
  });

  it("counts a partial workspace's incoming items", () => {
    const partial: Exclude<IncomingSummary, { branch: null }> = { branch: '/main', partial: true, headChangeset: 60, itemCount: 1 };
    expect(nextStepCardOf({ kind: 'incoming', incoming: partial })).toMatchObject({ title: '1 change on main', actions: [{ id: 'update' }] });
  });

  it('says a workspace that has downloaded nothing has no files yet, without counting the whole history', () => {
    const nothingDownloaded: Exclude<IncomingSummary, { branch: null }> = { branch: '/main', nothingDownloaded: true, headChangeset: 432654 };
    expect(nextStepCardOf({ kind: 'incoming', incoming: nothingDownloaded })).toMatchObject({
      title: 'Your workspace has no files yet',
      detail: 'Update to download the latest from main.',
      people: [],
      actions: [{ id: 'update', label: 'Update', primary: true }],
    });
  });

  it('names a shelve by its comment and when it was shelved; applying it keeps it', () => {
    const shelve = { shelve: { id: 8 }, title: 'Half-done login', detail: '2 hours ago · 3 changes' } as MyShelve;
    expect(nextStepCardOf({ kind: 'shelve', shelve })).toMatchObject({
      title: 'Half-done login',
      titleTip: 'Shelve 8: Half-done login',
      detail: 'Shelved on this changeset 2 hours ago · 3 changes',
      actions: [{ id: 'applyShelve', label: 'Apply', primary: true }, { id: 'viewShelve', label: 'View', primary: false }],
      dismissible: true,
    });
  });

  it('says what the workspace is loaded from off a branch, and offers to switch', () => {
    expect(nextStepCardOf({ kind: 'fixedPoint', selector: { kind: 'changeset', name: '42' } })).toMatchObject({ title: 'On changeset 42', actions: [{ id: 'switchBranch', label: 'Switch branch…' }] });
    expect(nextStepCardOf({ kind: 'fixedPoint', selector: { kind: 'label', name: 'v1.2' } }).title).toBe('On label v1.2');
  });

  it("names the task's branch to get reviewed, and where it merges", () => {
    expect(nextStepCardOf({ kind: 'task', step: { kind: 'create', branch: taskBranch } })).toMatchObject({
      icon: 'createRequest',
      title: 'Get scm1009594 reviewed',
      titleTip: '/main/scm1009594',
      detail: 'Open a merge request, or',
      detailLink: { label: 'merge into main', tip: 'Finish the task without a merge request: merge /main/scm1009594 into /main' },
      actions: [],
    });
    expect(nextStepCardOf({ kind: 'task', step: { kind: 'mergeTask', branch: taskBranch } })).toMatchObject({ title: 'Finish scm1009594', detail: 'Merge it into main.' });
  });

  it("titles a request by its title's first line, its detail where it stands", () => {
    expect(nextStepCardOf({ kind: 'task', step: { kind: 'waiting', request: request('Under review') } })).toMatchObject({
      icon: 'request',
      title: 'Login screen',
      detail: 'Waiting for 1 reviewer',
      people: ['ana'],
    });
    expect(nextStepCardOf({ kind: 'task', step: { kind: 'draft', request: request('Under review', 'Draft') } })).toMatchObject({ tone: 'neutral', detail: 'Draft: mark it ready when you want it reviewed.' });
    expect(nextStepCardOf({ kind: 'task', step: { kind: 'reviewed', request: request('Reviewed'), merge: {} as never } })).toMatchObject({
      detail: 'Reviewed and ready to merge.',
      mergeRequest: { state: 'Open', destination: '/main' },
    });
    expect(nextStepCardOf({ kind: 'task', step: { kind: 'rework', request: request('Rework required') } }, { changeRequests: 3, questions: 0 }).detail).toBe('3 change requests to apply');
  });
});

describe('stacksActions', () => {
  const action = { id: 'update', label: 'Update', primary: true } as const;
  const create = { kind: 'create', label: 'Create merge request', primary: true } as const;

  it("lays one button beside the words and several under them, counting a task's merge without a request", () => {
    expect(stacksActions({ actions: [action] }, undefined)).toBe(false);
    expect(stacksActions({ actions: [action, { ...action, id: 'viewShelve' }] }, undefined)).toBe(true);
    expect(stacksActions({ actions: [] }, { actions: [create] })).toBe(false);
    expect(stacksActions({ actions: [] }, { actions: [create], taskMerge: { source: 'a', destination: 'b', tip: 't', subdued: true } })).toBe(true);
  });
});

describe('cardOf', () => {
  it("gives a finished task its own card, and every other step this one", () => {
    const task = { branch: '/main/task', destination: '/main', changesetId: 52, hidden: false };
    expect(cardOf({ kind: 'task', step: { kind: 'finished', task } })).toEqual({ kind: 'finishedTask', task });
    expect(cardOf({ kind: 'fixedPoint', selector: { kind: 'changeset', name: '42' } })).toEqual({ kind: 'card', step: { kind: 'fixedPoint', selector: { kind: 'changeset', name: '42' } } });
  });
});

describe('holdsBack', () => {
  it('is true only for new changesets, which nothing more checks in before', () => {
    expect(holdsBack({ kind: 'incoming', incoming: incoming() })).toBe(true);
    expect(holdsBack({ kind: 'task', step: { kind: 'create', branch: taskBranch } })).toBe(false);
    expect(holdsBack({ kind: 'fixedPoint', selector: { kind: 'changeset', name: '42' } })).toBe(false);
  });
});

describe('taskButtonsOnRow', () => {
  const view = { actions: [{ kind: 'create', label: 'Create merge request', primary: true }], taskMerge: { source: 'a', destination: 'b', tip: 't', subdued: true } } as const;

  it('leaves the merge without a request to the detail\'s link, when the card says it there', () => {
    expect(taskButtonsOnRow({ ...view, actions: [...view.actions] }, { detailLink: { label: 'merge into main', tip: 't' } })).toEqual({ actions: [...view.actions], taskMerge: undefined });
  });

  it('keeps it as a button otherwise: the merge alone, when the reviews could not be read', () => {
    expect(taskButtonsOnRow({ actions: [], taskMerge: view.taskMerge }, {})).toEqual({ actions: [], taskMerge: view.taskMerge });
  });
});
