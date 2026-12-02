import type { FileNotUpdated, NotUpdatedReason } from '@shared/domain/filesNotUpdated';
import { pluralize } from '../../lib/text';
import type { CheckState } from '../../ui/Checkbox';

export interface NotUpdatedRow {
  path: string;
  /** A word or two on the row: why the file kept its old version. */
  tag: string;
  /** The tag's tooltip: what happened, in full. */
  tip: string;
  checked: boolean;
  selected: boolean;
}

/** The selected file in full: what happened to it, in `cm`'s words, and what to do about it. */
export interface NotUpdatedDetail {
  path: string;
  happened: string;
  next: string;
}

/** A button the dialog shows only when it applies to some file, enabled when it applies to a checked one. */
export type NotUpdatedAction = 'hidden' | 'enabled' | 'disabled';

/** What the dialog shows for the files an update or a switch couldn't write, and the ways out it offers. */
export interface NotUpdatedView {
  title: string;
  intro: string;
  rows: NotUpdatedRow[];
  /** The selected file, or the first one; null with none. */
  detail: NotUpdatedDetail | null;
  /** The checkbox above the rows: every row checked, none, or some. */
  allChecked: CheckState;
  /** Updating the checked files again brings them once nothing holds them: not those changed here, skipped again. */
  retry: NotUpdatedAction;
  /** Undoing the checked files changed here, then updating the checked files, takes the new version over yours. */
  discard: NotUpdatedAction;
  /** Incoming merges the files changed here with their new version. */
  offersIncoming: boolean;
  /** The way out most of them need: trying again, unless every file was changed here. */
  primary: 'retry' | 'incoming';
}

const TAGS: Record<NotUpdatedReason, string> = { inUse: 'In use', changedHere: 'Changed here', other: 'Not written' };

const NEXT: Record<NotUpdatedReason, string> = {
  inUse: 'Close the program that has it open, then try again.',
  changedHere: 'Merge the new version in Incoming, or discard your changes to take it.',
  other: 'Fix this, then try again.',
};

export function notUpdatedViewOf(files: readonly FileNotUpdated[], checked: ReadonlySet<string>, selectedPath?: string): NotUpdatedView {
  const one = files.length === 1;
  const selected = files.find((file) => file.path === selectedPath) ?? files[0];
  const reasons = new Set(files.map((file) => file.reason));
  const checkedFiles = checkedFilesOf(files, checked);
  const canRetry = [...reasons].some((reason) => reason !== 'changedHere');
  return {
    title: `${pluralize(files.length, 'file')} ${one ? 'wasn’t' : 'weren’t'} updated`,
    intro: introOf(reasons, one),
    rows: files.map((file) => ({ path: file.path, tag: TAGS[file.reason], tip: tipOf(file), checked: checked.has(file.path), selected: file === selected })),
    detail: selected ? { path: selected.path, happened: selected.message, next: NEXT[selected.reason] } : null,
    allChecked: checkedFiles.length === 0 ? false : checkedFiles.length === files.length ? true : 'mixed',
    retry: actionOf(canRetry, checkedFiles.some((file) => file.reason !== 'changedHere')),
    discard: actionOf(reasons.has('changedHere'), checkedFiles.some((file) => file.reason === 'changedHere')),
    offersIncoming: reasons.has('changedHere'),
    primary: canRetry ? 'retry' : 'incoming',
  };
}

/** The file `step` rows away from the selected one, staying at the list's ends. */
export function pathAfter(files: readonly FileNotUpdated[], selectedPath: string, step: 1 | -1): string {
  const index = files.findIndex((file) => file.path === selectedPath);
  return files[Math.min(Math.max(index + step, 0), files.length - 1)]?.path ?? selectedPath;
}

/** The checked files, in the list's order. */
export function checkedFilesOf(files: readonly FileNotUpdated[], checked: ReadonlySet<string>): FileNotUpdated[] {
  return files.filter((file) => checked.has(file.path));
}

function actionOf(applies: boolean, appliesToChecked: boolean): NotUpdatedAction {
  if (!applies) return 'hidden';
  return appliesToChecked ? 'enabled' : 'disabled';
}

function introOf(reasons: ReadonlySet<NotUpdatedReason>, one: boolean): string {
  const only = reasons.size === 1 ? [...reasons][0] : undefined;
  if (only === 'inUse') return `Another program has ${one ? 'it' : 'them'} open. Close it, then try again.`;
  if (only === 'changedHere') return `You changed ${one ? 'it' : 'them'} here, so ${one ? 'it keeps' : 'they keep'} your version. Merge the new one in Incoming, or discard your changes to take it.`;
  return `${one ? 'It keeps its' : 'They keep their'} old version. Fix what the list says, then try again.`;
}

function tipOf(file: FileNotUpdated): string {
  switch (file.reason) {
    case 'inUse':
      return 'Another program has it open.';
    case 'changedHere':
      return 'You changed it here. Incoming merges it with the new version.';
    case 'other':
      return file.message;
  }
}
