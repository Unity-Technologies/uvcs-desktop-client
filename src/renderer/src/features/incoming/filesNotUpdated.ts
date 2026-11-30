import type { FileNotUpdated, NotUpdatedReason } from '@shared/domain/filesNotUpdated';
import { pluralize } from '../../lib/text';

export interface NotUpdatedRow {
  path: string;
  /** A word or two on the row: why the file kept its old version. */
  tag: string;
  /** The tag's tooltip: what happened, in full. */
  tip: string;
}

/** What the dialog shows for the files an update or a switch couldn't write, and the ways out it offers. */
export interface NotUpdatedView {
  title: string;
  intro: string;
  rows: NotUpdatedRow[];
  /** Updating again brings the files once nothing holds them: not those changed here, which it skips again. */
  canRetry: boolean;
  /** Incoming merges the files changed here with their new version. */
  offersIncoming: boolean;
  /** The way out most of them need: trying again, unless every file was changed here. */
  primary: 'retry' | 'incoming';
}

const TAGS: Record<NotUpdatedReason, string> = { inUse: 'In use', changedHere: 'Changed here', other: 'Not written' };

export function notUpdatedViewOf(files: readonly FileNotUpdated[]): NotUpdatedView {
  const one = files.length === 1;
  const reasons = new Set(files.map((file) => file.reason));
  const canRetry = [...reasons].some((reason) => reason !== 'changedHere');
  return {
    title: `${pluralize(files.length, 'file')} ${one ? 'wasn’t' : 'weren’t'} updated`,
    intro: introOf(reasons, one),
    rows: files.map((file) => ({ path: file.path, tag: TAGS[file.reason], tip: tipOf(file) })),
    canRetry,
    offersIncoming: reasons.has('changedHere'),
    primary: canRetry ? 'retry' : 'incoming',
  };
}

function introOf(reasons: ReadonlySet<NotUpdatedReason>, one: boolean): string {
  const only = reasons.size === 1 ? [...reasons][0] : undefined;
  if (only === 'inUse') return `Another program has ${one ? 'it' : 'them'} open. Close it, then try again.`;
  if (only === 'changedHere') return `You changed ${one ? 'it' : 'them'} here, so ${one ? 'it keeps' : 'they keep'} your version. Merge the new one in Incoming.`;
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
