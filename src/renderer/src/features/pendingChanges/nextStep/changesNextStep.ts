import type { IncomingSummary } from '@shared/domain/incoming';
import type { WorkspaceSelector } from '@shared/domain/workspace';
import type { TaskNextStep } from '../../mergeTask/taskNextStep';
import type { MyShelve } from '../../shelves/myShelves';

/** Something coming in to update to: changesets on the branch, a partial workspace's items, or the whole branch. */
export type IncomingToUpdate = Exclude<IncomingSummary, { branch: null }>;

/**
 * The one thing Changes offers on a clean workspace, under "No pending changes" or a check-in's success
 * (docs/features/changes.md "Nothing pending: the next step"). `reading` while something it would rank higher
 * is still being read: nothing shows yet, so no card shows only to be replaced a moment later.
 */
export type ChangesNextStep =
  | { kind: 'reading' }
  | { kind: 'none' }
  | { kind: 'task'; step: Exclude<TaskNextStep, { kind: 'none' }> }
  | { kind: 'incoming'; incoming: IncomingToUpdate }
  | { kind: 'shelve'; shelve: MyShelve }
  | { kind: 'fixedPoint'; selector: WorkspaceSelector };

/** What it's decided from: each undefined while still being read, null when there's none (or it couldn't be read). */
export interface ChangesNextStepInput {
  selector: WorkspaceSelector | undefined;
  /** The branch's task step once final (`taskStepSettled`). */
  task: TaskNextStep | undefined;
  incoming: IncomingSummary | null | undefined;
  shelve: MyShelve | null | undefined;
}

/**
 * The most useful next step, by what the user can do now before what they can only watch: what came in first, since
 * nothing more checks in until the workspace is updated; their task's own step (create its merge request, get it
 * ready, apply its change requests, merge it, what to do once merged); a shelve made right here, to apply; the request still waiting for reviewers; off a branch, a switch to
 * one. Only one shows; starting a new task on a branch is always offered under it (`NothingPending`).
 */
export function changesNextStepOf({ selector, task: step, incoming, shelve }: ChangesNextStepInput): ChangesNextStep {
  if (!selector) return READING;
  if (selector.kind !== 'branch') return { kind: 'fixedPoint', selector };

  if (incoming === undefined) return READING;
  if (incoming && hasSomethingIncoming(incoming)) return { kind: 'incoming', incoming };

  if (!step) return READING;
  if (step.kind !== 'none' && step.kind !== 'waiting') return { kind: 'task', step };

  if (shelve === undefined) return READING;
  if (shelve) return { kind: 'shelve', shelve };

  return step.kind === 'waiting' ? { kind: 'task', step } : NONE;
}

function hasSomethingIncoming(incoming: IncomingSummary): incoming is IncomingToUpdate {
  if (incoming.branch === null) return false;
  // A workspace that has downloaded nothing has the whole branch to bring.
  if ('nothingDownloaded' in incoming) return true;
  return 'partial' in incoming ? incoming.itemCount > 0 : incoming.changesetCount > 0;
}

const READING: ChangesNextStep = { kind: 'reading' };
const NONE: ChangesNextStep = { kind: 'none' };

/** The step to show, if any: none while reading or when there's nothing to offer. */
export function shownNextStep(step: ChangesNextStep): Exclude<ChangesNextStep, { kind: 'reading' | 'none' }> | undefined {
  return step.kind === 'reading' || step.kind === 'none' ? undefined : step;
}

/**
 * What came in, as `changesNextStepOf` takes it: a check that failed holds back nothing ranked below it, nor does one
 * that waits while a first update downloads the whole branch (`useIncomingCheckWaits`): it never answers meanwhile.
 */
export function incomingInputOf(known: IncomingSummary | undefined, checkPending: boolean, downloading: boolean): IncomingSummary | null | undefined {
  if (downloading) return null;
  return known ?? (checkPending ? undefined : null);
}

/** Where the shelve to offer stands (`useChangesNextStep`): the shelves listed, and the repository's GUID, which keeps the dismissed ones. */
export interface ShelveReads {
  shelvesPending: boolean;
  /** The shelve made on the changeset loaded, dismissed or not; undefined when there's none. */
  madeHere: MyShelve | undefined;
  /** The same, less those the user dismissed: known once the GUID is. */
  notDismissed: MyShelve | undefined;
  /** The repository's GUID is known, so its dismissed shelves are. */
  guidKnown: boolean;
  /** The GUID couldn't be read: nothing counts as dismissed. */
  guidUnreadable: boolean;
}

/**
 * The shelve to offer, as `changesNextStepOf` takes it. The GUID is asked for only once there's a shelve made here, and
 * waited for only then; one that can't be read lets the shelve show, as dismissing it couldn't have been kept.
 */
export function shelveInputOf({ shelvesPending, madeHere, notDismissed, guidKnown, guidUnreadable }: ShelveReads): MyShelve | null | undefined {
  if (shelvesPending) return undefined;
  if (!madeHere) return null;
  if (guidUnreadable) return madeHere;
  if (!guidKnown) return undefined;
  return notDismissed ?? null;
}
