import type { WorkspaceSelector } from '@shared/domain/workspace';
import { branchWorkedOn } from '../../components/workingObject';
import { branchLabel } from '../../lib/branchLabels';
import { formatSize } from '../../lib/formatDate';
import { formatCount, pluralize } from '../../lib/text';

export type CheckinMode = 'checkin' | 'shelve';

interface CheckinButtonState {
  mode: CheckinMode;
  /** How many changes the list holds; undefined until they are read, when the button only names what it does. */
  listedCount: number | undefined;
  includedCount: number;
  /** What the workspace is loaded from: the button names a branch it checks in to, and nothing else. */
  workingOn: WorkspaceSelector | undefined;
  uploadBytes: number;
  /** A merge is pending: checking in completes it. */
  merging: boolean;
  /** Changesets on the branch the workspace doesn't have yet: the button updates first. */
  behindCount: number;
  /** Review mode is on and every change checked in is reviewed. */
  allReviewed: boolean;
  /** Shelving keeps the changes in the workspace instead of undoing them. */
  keepShelved?: boolean;
  /** Checked changes the filter hides, which stay out until it shows them. */
  hiddenIncludedCount: number;
}

/** One wording of the button: the action, then the upload size and "to task", dimmed. */
export interface CheckinButtonText {
  action: string;
  size: string | null;
  target: string | null;
}

interface CheckinButtonLabel {
  /** Shorter and shorter wordings, for the button to show the first that fits; none cuts the action mid-word. */
  forms: CheckinButtonText[];
  /** The tooltip while the button can be used, naming the whole branch. */
  tip: string;
  /** "Leaves out 8 checked changes the filter hides", while it hides some and others go in; else null. */
  hiddenNote: string | null;
}

/**
 * What the check-in button says, e.g. "Check in 4 changes (1.1 MB) to task": the branch by its own name
 * (`branchLabel`), whole in the tooltip. As it narrows, the branch goes first, then the words ("Check in 4"), and the
 * size last: the top bar names the branch, while nothing else tells what the check-in uploads. Behind the branch head it updates first
 * ("Update & check in 4 changes"); once every change is reviewed, "Check in reviewed changes". While the filter hides
 * checked changes, it counts out of every checked one ("Check in 1 of 9 changes") and `hiddenNote` says what stays
 * out: filtering to check in only some files is meant, so it's said, never asked.
 */
export function checkinButtonLabel({ mode, listedCount, includedCount, workingOn, uploadBytes, merging, behindCount, allReviewed, keepShelved, hiddenIncludedCount }: CheckinButtonState): CheckinButtonLabel {
  const branchName = branchWorkedOn(workingOn) ?? '';
  const size = includedCount > 0 && uploadBytes > 0 ? formatSize(uploadBytes) : null;
  const leavesHidden = listedCount !== undefined && includedCount > 0 && hiddenIncludedCount > 0;
  const hiddenNote = leavesHidden ? `Leaves out ${pluralize(hiddenIncludedCount, 'checked change')} the filter hides` : null;
  const count = leavesHidden ? `${formatCount(includedCount)} of ${formatCount(includedCount + hiddenIncludedCount)}` : formatCount(includedCount);
  const changes = leavesHidden ? `${count} changes` : pluralize(includedCount, 'change');
  if (mode === 'shelve') {
    const tip = keepShelved ? 'Shelve a copy; the changes stay here' : 'Shelve, then undo the changes here';
    if (listedCount === undefined) return { forms: [{ action: 'Shelve', size: null, target: null }], tip, hiddenNote };
    if (includedCount === 0) return { forms: [{ action: 'Nothing to shelve', size: null, target: null }], tip, hiddenNote };
    return { forms: shorterForms(`Shelve ${changes}`, `Shelve ${count}`, '', size), tip, hiddenNote };
  }
  if (listedCount === undefined) return { forms: [{ action: 'Check in', size: null, target: null }], tip: 'Check in', hiddenNote };
  if (includedCount === 0) return { forms: [{ action: 'Nothing to check in', size: null, target: null }], tip: 'Check in', hiddenNote };
  const tip = branchName ? `Check in to ${branchName}` : 'Check in';
  if (merging) return { forms: shorterForms('Check in merge', null, branchName, size), tip, hiddenNote };
  if (behindCount > 0) {
    const behindTip = branchName ? `Update, then check in to ${branchName}` : 'Update, then check in';
    return { forms: shorterForms(`Update & check in ${changes}`, `Update & check in ${count}`, branchName, size), tip: behindTip, hiddenNote };
  }
  if (allReviewed && !leavesHidden) return { forms: shorterForms('Check in reviewed changes', `Check in ${count}`, branchName, size), tip, hiddenNote };
  return { forms: shorterForms(`Check in ${changes}`, `Check in ${count}`, branchName, size), tip, hiddenNote };
}

/** The button tooltip's dimmed lines: what the filter leaves out, then what the check-in uploads (`describeUpload`). */
export function checkinButtonTipSub(hiddenNote: string | null, uploadDescription: string | null): string | undefined {
  return [hiddenNote, uploadDescription].filter(Boolean).join('\n') || undefined;
}

function shorterForms(action: string, shortAction: string | null, branchName: string, size: string | null): CheckinButtonText[] {
  const target = branchName ? `to ${branchLabel(branchName)}` : null;
  const short = shortAction ?? action;
  const forms = [
    { action, size, target },
    { action, size, target: null },
    { action: short, size, target: null },
    { action: short, size: null, target: null },
  ];
  return forms.filter((form, index) => forms.findIndex((other) => sameText(other, form)) === index);
}

function sameText(a: CheckinButtonText, b: CheckinButtonText): boolean {
  return a.action === b.action && a.size === b.size && a.target === b.target;
}

/**
 * Why the check-in button can't be used right now, for its tooltip; null when it can. `count` is what the mode takes
 * of the `includedCount` changes checked the filter shows: a shelve leaves private files and links out
 * (`isShelvable`). `listedCount` (every change listed) is undefined until the changes are read. `hiddenIncludedCount`
 * checked changes the filter hides go in only once it shows them.
 */
export function checkinDisabledReason(mode: CheckinMode, count: number, includedCount: number, listedCount: number | undefined, hiddenIncludedCount: number): string | null {
  if (count > 0) return null;
  if (listedCount === undefined) return 'Reading the pending changes';
  if (listedCount === 0) return 'No pending changes';
  if (includedCount === 0 && hiddenIncludedCount > 0) return 'The filter hides every checked change';
  if (mode === 'checkin') return 'Select changes to check in';
  return includedCount > 0 ? "Private files and links can't be shelved" : 'Select changes to shelve';
}

/**
 * Whether the mode caret beside the button can be used. With nothing listed (or not read yet) it is disabled with the
 * button, as one split button, and the panel goes back to checking in. With changes but none of them checked it stays
 * usable, so a shelve that can take none of them ("Private files and links can't be shelved") can go back to checking in.
 */
export function canChangeCheckinMode(listedCount: number | undefined, busy: boolean): boolean {
  return !busy && listedCount !== undefined && listedCount > 0;
}
