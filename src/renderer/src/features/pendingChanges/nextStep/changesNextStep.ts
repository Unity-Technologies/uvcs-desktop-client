import type { IncomingSummary } from '@shared/domain/incoming';
import type { WorkspaceSelector } from '@shared/domain/workspace';
import type { TaskNextStep } from '../../mergeTask/taskNextStep';
import type { MyShelve } from '../../shelves/myShelves';

/** Something coming in to update to: changesets on the branch, or a partial workspace's items. */
export type IncomingToUpdate = Exclude<IncomingSummary, { branch: null }>;

/**
 * The one thing Changes offers on a clean workspace, under "No pending changes" or a check-in's success
 * (docs/features/pending-changes.md "Nothing pending: the next step"). `reading` while something it would rank higher
 * is still being read: nothing shows yet, so no card shows only to be replaced a moment later.
 */
export type ChangesNextStep =
  | { kind: 'reading' }
  | { kind: 'none' }
  | { kind: 'task'; step: Exclude<TaskNextStep, { kind: 'none' }> }
  | { kind: 'incoming'; incoming: IncomingToUpdate }
  | { kind: 'shelve'; shelve: MyShelve }
  | { kind: 'fixedPoint'; selector: WorkspaceSelector }
  | { kind: 'startTask'; branch: string };

/** What it's decided from: each undefined while still being read, null when there's none (or it couldn't be read). */
export interface ChangesNextStepInput {
  selector: WorkspaceSelector | undefined;
  /** The branch's task step once final (`taskStepSettled`), and whether the branch is a task at all. */
  task: { step: TaskNextStep; onTaskBranch: boolean } | undefined;
  incoming: IncomingSummary | null | undefined;
  shelve: MyShelve | null | undefined;
  /** The user said not to suggest starting a task again. */
  startTaskDismissed: boolean;
}

/**
 * The most useful next step, by what the user can do now before what they can only watch: their task's own step
 * (create its merge request, get it ready, apply its change requests, merge it, what to do once merged); what came in,
 * to update to; a shelve made right here, to apply; the request still waiting for reviewers; off a branch, a switch to
 * one; and on a branch that is no task, starting one. Only one shows.
 */
export function changesNextStepOf({ selector, task, incoming, shelve, startTaskDismissed }: ChangesNextStepInput): ChangesNextStep {
  if (!selector) return READING;
  if (selector.kind !== 'branch') return { kind: 'fixedPoint', selector };

  if (!task) return READING;
  const { step, onTaskBranch } = task;
  if (step.kind !== 'none' && step.kind !== 'waiting') return { kind: 'task', step };

  if (incoming === undefined) return READING;
  if (incoming && hasSomethingIncoming(incoming)) return { kind: 'incoming', incoming };

  if (shelve === undefined) return READING;
  if (shelve) return { kind: 'shelve', shelve };

  if (step.kind === 'waiting') return { kind: 'task', step };
  if (!onTaskBranch && !startTaskDismissed) return { kind: 'startTask', branch: selector.name };
  return NONE;
}

function hasSomethingIncoming(incoming: IncomingSummary): incoming is IncomingToUpdate {
  if (incoming.branch === null) return false;
  return 'partial' in incoming ? incoming.itemCount > 0 : incoming.changesetCount > 0;
}

const READING: ChangesNextStep = { kind: 'reading' };
const NONE: ChangesNextStep = { kind: 'none' };

/** The step to show, if any: none while reading or when there's nothing to offer. */
export function shownNextStep(step: ChangesNextStep): Exclude<ChangesNextStep, { kind: 'reading' | 'none' }> | undefined {
  return step.kind === 'reading' || step.kind === 'none' ? undefined : step;
}
