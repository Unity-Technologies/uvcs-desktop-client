import { describe, expect, it } from 'vitest';
import type { IncomingSummary } from '@shared/domain/incoming';
import type { MergeRequestReview } from '../../codeReviews/mergeRequestState';
import type { FinishedTask } from '../../mergeTask/finishedTask';
import type { TaskNextStep } from '../../mergeTask/taskNextStep';
import type { MyShelve } from '../../shelves/myShelves';
import { changesNextStepOf, incomingInputOf, shelveInputOf, type ChangesNextStepInput } from './changesNextStep';

const onTask = { kind: 'branch', name: '/main/task' } as const;
const taskBranch = { name: '/main/task', parent: '/main' };
const request = { id: 12 } as MergeRequestReview;

const NONE: TaskNextStep = { kind: 'none' };
const CREATE: TaskNextStep = { kind: 'create', branch: taskBranch };
const WAITING: TaskNextStep = { kind: 'waiting', request };

const incoming = (changesetCount: number): IncomingSummary => ({
  branch: '/main/task',
  loadedChangeset: 50,
  headChangeset: 50 + changesetCount,
  changesetCount,
  countCapped: false,
  authors: ['ana'],
});
const shelve = { shelve: { id: 8 }, title: 'Half-done login' } as MyShelve;

/** A clean task branch: everything read, nothing to offer. */
function input(more: Partial<ChangesNextStepInput> = {}): ChangesNextStepInput {
  return { selector: onTask, task: NONE, incoming: incoming(0), shelve: null, ...more };
}

const kindOf = (more: Partial<ChangesNextStepInput>) => changesNextStepOf(input(more)).kind;

describe('changesNextStepOf, the one next step Changes offers on a clean workspace', () => {
  it('offers what came in first: nothing more checks in until the workspace is updated', () => {
    expect(changesNextStepOf(input({ task: CREATE, incoming: incoming(3), shelve }))).toEqual({ kind: 'incoming', incoming: incoming(3) });
  });

  it("offers the task's own step next, over a shelve", () => {
    expect(changesNextStepOf(input({ task: CREATE, shelve }))).toEqual({ kind: 'task', step: CREATE });
    for (const step of [
      { kind: 'draft', request },
      { kind: 'rework', request },
      { kind: 'mergeTask', branch: taskBranch },
      { kind: 'finished', task: {} as FinishedTask },
    ] as TaskNextStep[]) {
      expect(kindOf({ task: step, shelve })).toBe('task');
    }
  });

  it('offers what came in, to update to', () => {
    expect(changesNextStepOf(input({ incoming: incoming(3), shelve }))).toEqual({ kind: 'incoming', incoming: incoming(3) });
  });

  it("counts a partial workspace's incoming items", () => {
    const partial: IncomingSummary = { branch: '/main/task', partial: true, headChangeset: 60, itemCount: 4 };
    expect(kindOf({ incoming: partial })).toBe('incoming');
    expect(kindOf({ incoming: { ...partial, itemCount: 0 } })).toBe('none');
  });

  it('offers the first update to a workspace that has downloaded nothing', () => {
    const nothingDownloaded: IncomingSummary = { branch: '/main', nothingDownloaded: true, headChangeset: 432654 };
    expect(changesNextStepOf(input({ incoming: nothingDownloaded, shelve }))).toEqual({ kind: 'incoming', incoming: nothingDownloaded });
  });

  it('offers a shelve made right here when nothing came in', () => {
    expect(changesNextStepOf(input({ shelve }))).toEqual({ kind: 'shelve', shelve });
  });

  it('shows a request waiting for its reviewers only when there is nothing to do: it can only be watched', () => {
    expect(kindOf({ task: WAITING, incoming: incoming(2) })).toBe('incoming');
    expect(kindOf({ task: WAITING, shelve })).toBe('shelve');
    expect(changesNextStepOf(input({ task: WAITING }))).toEqual({ kind: 'task', step: WAITING });
  });

  it('offers a switch to a branch off one, whatever else is known', () => {
    const changeset = { kind: 'changeset', name: '42' } as const;
    expect(changesNextStepOf(input({ selector: changeset, task: undefined, incoming: undefined, shelve }))).toEqual({ kind: 'fixedPoint', selector: changeset });
    expect(kindOf({ selector: { kind: 'label', name: 'v1.2' } })).toBe('fixedPoint');
  });

  it('offers nothing on a task branch with nothing to do', () => {
    expect(kindOf({})).toBe('none');
  });

  it('waits while something ranked higher is still read, so no card shows only to be replaced', () => {
    expect(kindOf({ selector: undefined })).toBe('reading');
    expect(kindOf({ task: undefined, shelve })).toBe('reading');
    expect(kindOf({ incoming: undefined, task: CREATE })).toBe('reading');
    expect(kindOf({ incoming: undefined, shelve })).toBe('reading');
    expect(kindOf({ shelve: undefined, task: WAITING })).toBe('reading');
  });

  it('shows what ranks higher without waiting for what ranks lower', () => {
    expect(kindOf({ incoming: incoming(2), task: undefined, shelve: undefined })).toBe('incoming');
    expect(kindOf({ task: CREATE, shelve: undefined })).toBe('task');
  });

  it('goes on without what could not be read', () => {
    expect(kindOf({ incoming: null, shelve })).toBe('shelve');
  });
});

describe('incomingInputOf', () => {
  it('waits for the check, and goes on without it once it failed', () => {
    expect(incomingInputOf(incoming(2), false, false)).toEqual(incoming(2));
    expect(incomingInputOf(undefined, true, false)).toBeUndefined();
    expect(incomingInputOf(undefined, false, false)).toBeNull();
  });

  it("holds back nothing while the check waits for a first update, which brings the whole branch: the rest of the list shows", () => {
    expect(incomingInputOf(undefined, true, true)).toBeNull();
    expect(changesNextStepOf(input({ incoming: incomingInputOf(undefined, true, true) }))).toEqual({ kind: 'none' });
  });
});

describe('shelveInputOf', () => {
  const reads = { shelvesPending: false, madeHere: shelve, notDismissed: shelve, guidKnown: true, guidUnreadable: false };

  it('waits for the shelves, and offers none when none was made here', () => {
    expect(shelveInputOf({ ...reads, shelvesPending: true })).toBeUndefined();
    expect(shelveInputOf({ ...reads, madeHere: undefined, notDismissed: undefined, guidKnown: false })).toBeNull();
  });

  it("waits for the repository's GUID only when there is a shelve to offer", () => {
    expect(shelveInputOf({ ...reads, guidKnown: false, notDismissed: undefined })).toBeUndefined();
  });

  it('offers the shelve unless the user dismissed it', () => {
    expect(shelveInputOf(reads)).toBe(shelve);
    expect(shelveInputOf({ ...reads, notDismissed: undefined })).toBeNull();
  });

  it("offers it when the GUID can't be read: no dismissal could have been kept", () => {
    expect(shelveInputOf({ ...reads, guidKnown: false, guidUnreadable: true, notDismissed: undefined })).toBe(shelve);
  });
});
