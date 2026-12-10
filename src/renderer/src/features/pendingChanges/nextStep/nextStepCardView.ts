import type { MergeRequestInfo } from '@shared/domain/codeReview';
import type { SelectorKind } from '@shared/domain/workspace';
import type { ShortcutId } from '@shared/shortcuts/shortcutRegistry';
import { branchLabel } from '../../../lib/branchLabels';
import { listNames, pluralize, pluralizeAtLeast } from '../../../lib/text';
import { displayName } from '../../../lib/userName';
import type { OpenItems } from '../../codeReviews/mergeCard';
import type { FinishedTask } from '../../mergeTask/finishedTask';
import { taskNextStepView, type TaskNextStep, type TaskNextStepView } from '../../mergeTask/taskNextStep';
import type { SuggestionTone } from '../../../ui/SuggestionList';
import type { ChangesNextStep } from './changesNextStep';
import { NOTHING_DOWNLOADED_DETAIL, nothingDownloadedTitle } from '../../incoming/nothingDownloaded';

/** A step to show: not `reading`, not `none`. */
export type ShownNextStep = Exclude<ChangesNextStep, { kind: 'reading' | 'none' }>;

/** A step this card describes: a finished task has its own card (`FinishedTaskCard`), wherever it shows. */
export type CardNextStep = Exclude<ShownNextStep, { kind: 'task' }> | { kind: 'task'; step: Exclude<TaskNextStep, { kind: 'none' | 'finished' }> };

/** Which card says a step: this one, or a finished task's own. */
export function cardOf(step: ShownNextStep): { kind: 'card'; step: CardNextStep } | { kind: 'finishedTask'; task: FinishedTask } {
  if (step.kind === 'task' && step.step.kind === 'finished') return { kind: 'finishedTask', task: step.step.task };
  return { kind: 'card', step: step as CardNextStep };
}

/** The card's glyph, and the color its tile takes. */
export type NextStepIcon = 'incoming' | 'shelve' | 'fixedPoint' | 'createRequest' | 'finishTask' | 'request';


/** A button of a step that isn't the task's (`taskNextStepView` names those). */
export type NextStepAction = { id: 'update' | 'applyShelve' | 'viewShelve' | 'switchBranch'; label: string; tip?: string; primary: boolean };

/** The shortcut that does what a button does, shown in its tooltip so the keyboard is learned along the way. */
export const NEXT_STEP_SHORTCUTS: Partial<Record<NextStepAction['id'], ShortcutId>> = { update: 'updateWorkspace', switchBranch: 'switchBranch' };

/** What the next step's row says (`NextStepRow` draws it). */
export interface NextStepCardView {
  icon: NextStepIcon;
  /** For `request`: the request whose state its glyph draws (`MergeRequestStateIcon`). */
  mergeRequest?: MergeRequestInfo;
  tone: SuggestionTone;
  title: string;
  /** The title whole, or more about it, where the card may cut it short. */
  titleTip?: string;
  detail: string;
  /** A second, quieter way, as a link ending the detail: merging a task without a merge request. */
  detailLink?: { label: string; tip: string };
  /** Who's behind it, as avatars before the detail: who checked in what came in, the reviewers still to review. */
  people: string[];
  /** Its own buttons; a task's come from `taskNextStepView`. */
  actions: NextStepAction[];
  /** Offered for what the user may simply not want: a shelve kept on purpose. */
  dismissible: boolean;
}

/** How many people's faces show at most, the rest in the words. */
const MAX_FACES = 3;

/** The card for a step: one plain title saying what's there, one line of detail, the buttons that act on it. */
export function nextStepCardOf(step: CardNextStep, open?: OpenItems): NextStepCardView {
  switch (step.kind) {
    case 'incoming':
      return incomingCard(step.incoming);
    case 'shelve': {
      const { shelve, title, detail } = step.shelve;
      return {
        icon: 'shelve',
        tone: 'neutral',
        title,
        titleTip: `Shelve ${shelve.id}: ${title}`,
        detail: `Shelved on this changeset ${detail}`,
        people: [],
        actions: [
          { id: 'applyShelve', label: 'Apply', tip: 'Bring the shelved changes back; the shelve stays', primary: true },
          { id: 'viewShelve', label: 'View', tip: 'Show the shelved changes', primary: false },
        ],
        dismissible: true,
      };
    }
    case 'fixedPoint':
      return {
        icon: 'fixedPoint',
        tone: 'caution',
        title: `On ${SELECTOR_WORDS[step.selector.kind]} ${step.selector.name}`,
        detail: 'Switch to a branch to get what others check in.',
        people: [],
        actions: [{ id: 'switchBranch', label: 'Switch branch…', primary: true }],
        dismissible: false,
      };
    case 'task':
      return taskCard(step.step, open);
  }
}

const SELECTOR_WORDS: Record<SelectorKind, string> = { branch: 'branch', changeset: 'changeset', label: 'label', shelve: 'shelve' };

function incomingCard(incoming: Extract<CardNextStep, { kind: 'incoming' }>['incoming']): NextStepCardView {
  const update: NextStepAction = { id: 'update', label: 'Update', tip: 'Bring your workspace up to date', primary: true };
  const on = branchLabel(incoming.branch);
  if ('partial' in incoming) {
    return { icon: 'incoming', tone: 'accent', title: `${pluralize(incoming.itemCount, 'item')} changed on ${on}`, detail: 'Update to bring them into your workspace.', people: [], actions: [update], dismissible: false };
  }
  if ('nothingDownloaded' in incoming) {
    const download: NextStepAction = { ...update, tip: `Download the latest from ${on}` };
    return { icon: 'incoming', tone: 'accent', title: nothingDownloadedTitle(incoming.branch), detail: NOTHING_DOWNLOADED_DETAIL, people: [], actions: [download], dismissible: false };
  }
  const authors = incoming.authors.map(displayName);
  return {
    icon: 'incoming',
    tone: 'accent',
    title: `${pluralizeAtLeast(incoming.changesetCount, incoming.countCapped, 'new changeset')} on ${on}`,
    detail: authors.length > 0 ? `From ${listNames(authors)}` : 'Update to bring them into your workspace.',
    people: incoming.authors.slice(0, MAX_FACES),
    actions: [update],
    dismissible: false,
  };
}

function taskCard(step: Extract<CardNextStep, { kind: 'task' }>['step'], open: OpenItems | undefined): NextStepCardView {
  const card = { people: [], actions: [], dismissible: false };
  switch (step.kind) {
    case 'create':
      return {
        ...card,
        icon: 'createRequest',
        tone: 'open',
        title: `Get ${branchLabel(step.branch.name)} reviewed`,
        titleTip: step.branch.name,
        detail: 'Open a merge request, or',
        detailLink: { label: `merge into ${branchLabel(step.branch.parent)}`, tip: `Finish the task without a merge request: merge ${step.branch.name} into ${step.branch.parent}` },
      };
    case 'mergeTask':
      return { ...card, icon: 'finishTask', tone: 'open', title: `Finish ${branchLabel(step.branch.name)}`, titleTip: step.branch.name, detail: `Merge it into ${branchLabel(step.branch.parent)}.` };
  }
  const line = taskNextStepView(step, { quiet: false, open }).line!;
  const stillReviewing = step.kind === 'waiting' ? step.request.reviewers.filter((reviewer) => reviewer.status === 'Under review').map((reviewer) => reviewer.name) : [];
  return {
    ...card,
    icon: 'request',
    mergeRequest: step.request.mergeRequest,
    tone: step.kind === 'draft' ? 'neutral' : 'open',
    title: line.title,
    titleTip: line.tip,
    detail: REQUEST_DETAIL[step.kind] ?? sentence(line.status),
    people: stillReviewing.slice(0, MAX_FACES),
  };
}

/** What a request's line says, as the card's detail where the line's few words aren't enough. */
const REQUEST_DETAIL: Partial<Record<'draft' | 'waiting' | 'rework' | 'reviewed', string>> = {
  draft: 'Draft: mark it ready when you want it reviewed.',
  reviewed: 'Reviewed and ready to merge.',
};

function sentence(words: string): string {
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * A step holds the user back when nothing more checks in until it's done: new changesets to update to. Only that one is
 * tinted; the others' primary button says what to do first.
 */
export function holdsBack(step: ShownNextStep): boolean {
  return step.kind === 'incoming';
}

/** The task's buttons on its row: the merge without a request leaves them for the detail's link when the card says it there. */
export function taskButtonsOnRow(view: TaskNextStepView, card: Pick<NextStepCardView, 'detailLink'>): TaskNextStepView {
  return card.detailLink ? { ...view, taskMerge: undefined } : view;
}

/** Several buttons go under the row's words; one sits beside them, keeping the row to its two lines. */
export function stacksActions(card: Pick<NextStepCardView, 'actions'>, taskView: TaskNextStepView | undefined): boolean {
  const count = taskView ? taskView.actions.length + (taskView.taskMerge ? 1 : 0) : card.actions.length;
  return count > 1;
}
