import { describe, expect, it } from 'vitest';
import type { IncomingSummary } from '@shared/domain/incoming';
import type { MergeRequestReview } from '../../codeReviews/mergeRequestState';
import type { FinishedTask } from '../../mergeTask/finishedTask';
import type { TaskNextStep } from '../../mergeTask/taskNextStep';
import type { MyShelve } from '../../shelves/myShelves';
import { changesNextStepOf, type ChangesNextStepInput } from './changesNextStep';

const onMain = { kind: 'branch', name: '/main' } as const;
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
  return { selector: onTask, task: { step: NONE, onTaskBranch: true }, incoming: incoming(0), shelve: null, startTaskDismissed: false, ...more };
}

const kindOf = (more: Partial<ChangesNextStepInput>) => changesNextStepOf(input(more)).kind;

describe('changesNextStepOf, the one next step Changes offers on a clean workspace', () => {
  it("offers the task's own step first, over what came in and a shelve", () => {
    expect(changesNextStepOf(input({ task: { step: CREATE, onTaskBranch: true }, incoming: incoming(3), shelve }))).toEqual({ kind: 'task', step: CREATE });
    for (const step of [
      { kind: 'draft', request },
      { kind: 'rework', request },
      { kind: 'mergeTask', branch: taskBranch },
      { kind: 'finished', task: {} as FinishedTask },
    ] as TaskNextStep[]) {
      expect(kindOf({ task: { step, onTaskBranch: true }, incoming: incoming(3) })).toBe('task');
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

  it('offers a shelve made right here when nothing came in', () => {
    expect(changesNextStepOf(input({ shelve }))).toEqual({ kind: 'shelve', shelve });
  });

  it('shows a request waiting for its reviewers only when there is nothing to do: it can only be watched', () => {
    expect(kindOf({ task: { step: WAITING, onTaskBranch: true }, incoming: incoming(2) })).toBe('incoming');
    expect(kindOf({ task: { step: WAITING, onTaskBranch: true }, shelve })).toBe('shelve');
    expect(changesNextStepOf(input({ task: { step: WAITING, onTaskBranch: true } }))).toEqual({ kind: 'task', step: WAITING });
  });

  it('offers a switch to a branch off one, whatever else is known', () => {
    const changeset = { kind: 'changeset', name: '42' } as const;
    expect(changesNextStepOf(input({ selector: changeset, task: undefined, incoming: undefined, shelve }))).toEqual({ kind: 'fixedPoint', selector: changeset });
    expect(kindOf({ selector: { kind: 'label', name: 'v1.2' } })).toBe('fixedPoint');
  });

  it('suggests starting a task on a branch that is no task, when there is nothing else, until dismissed', () => {
    expect(changesNextStepOf(input({ selector: onMain, task: { step: NONE, onTaskBranch: false } }))).toEqual({ kind: 'startTask', branch: '/main' });
    expect(kindOf({ selector: onMain, task: { step: NONE, onTaskBranch: false }, incoming: incoming(1) })).toBe('incoming');
    expect(kindOf({ selector: onMain, task: { step: NONE, onTaskBranch: false }, startTaskDismissed: true })).toBe('none');
  });

  it('offers nothing on a task branch with nothing to do', () => {
    expect(kindOf({})).toBe('none');
  });

  it('waits while something ranked higher is still read, so no card shows only to be replaced', () => {
    expect(kindOf({ selector: undefined })).toBe('reading');
    expect(kindOf({ task: undefined, shelve })).toBe('reading');
    expect(kindOf({ incoming: undefined, shelve })).toBe('reading');
    expect(kindOf({ shelve: undefined, task: { step: WAITING, onTaskBranch: true } })).toBe('reading');
  });

  it('shows what ranks higher without waiting for what ranks lower', () => {
    expect(kindOf({ task: { step: CREATE, onTaskBranch: true }, incoming: undefined, shelve: undefined })).toBe('task');
    expect(kindOf({ incoming: incoming(2), shelve: undefined })).toBe('incoming');
  });

  it('goes on without what could not be read', () => {
    expect(kindOf({ incoming: null, shelve })).toBe('shelve');
  });
});
