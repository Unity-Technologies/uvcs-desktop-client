import type { PendingChange } from '@shared/domain/pendingChanges';
import { statusTones } from '../../components/changeFilter';
import type { FileListFacts } from '../../components/fileListOrder';
import type { ItemPresence } from '../../components/ItemRow';
import type { StatusMark } from '../../components/ItemStatusMark';
import type { StatusTone } from '../../components/StatusBadge';
import { parsedDate } from '../../lib/parsedDate';
import { categoryOf, describeKindList, describeKinds, isContentKind, isMovedAndChanged, showsNoEdits, type ChangeCategory } from './changeCategories';

const TONES: Record<ChangeCategory, StatusTone> = {
  changed: 'changed',
  added: 'added',
  deleted: 'deleted',
  moved: 'moved',
  private: 'private',
  ignored: 'muted',
  cloaked: 'muted',
  hidden: 'muted',
};

export function changeTone(change: PendingChange): StatusTone {
  return TONES[categoryOf(change)];
}

/** What the Changes list knows of each change to sort it beyond its path (`fileListOrder`): its own status and date. */
export const PENDING_CHANGE_FACTS: FileListFacts<PendingChange> = { toneOf: changeTone, dateOf: changeDate };

/** When the change's file was last modified on disk; none for what has no file there (a deleted file, a folder). */
function changeDate(change: PendingChange): number | undefined {
  return parsedDate(change.lastModified);
}

/** The statuses the filter chips find a pending change by: a moved file that changed by C and M. */
export function changeTones(change: PendingChange): readonly StatusTone[] {
  return statusTones(changeTone(change), isMovedAndChanged(change));
}

/**
 * The status letter of a pending change, and what it means for its tooltip. A moved file that changed gets a C before
 * its M, each letter's tooltip naming its own kinds ("Changed"; "Checked out, Moved"). A file checked out and left as
 * it was says so beside its edited peers' "Checked out, Changed", as its row's "No edits" tag does (`showsNoEdits`).
 */
export function changeStatus(change: PendingChange): StatusMark {
  if (showsNoEdits(change)) return { tone: changeTone(change), label: `${describeKinds(change)}, No edits` };
  if (!isMovedAndChanged(change)) return { tone: changeTone(change), label: describeKinds(change) };
  return {
    tone: 'moved',
    label: describeKindList(change.kinds.filter((kind) => !isContentKind(kind))),
    changedLabel: describeKindList(change.kinds.filter(isContentKind)),
  };
}

/** Private items step back on their rows as in Files, ignored and cloaked ones further; a hidden change is controlled. */
export function changePresence(change: PendingChange): ItemPresence {
  const category = categoryOf(change);
  if (category === 'private') return 'private';
  return category === 'ignored' || category === 'cloaked' ? 'ignored' : 'controlled';
}
