import { useMemo, useState, type RefObject } from 'react';
import type { PendingChange } from '@shared/domain/pendingChanges';
import { workspacePlace } from '@shared/domain/place';
import { runWhileDiffExpanded } from '../../components/diffExpansionStore';
import { hotkey } from '../../lib/shortcutRegistry';
import { useShortcut } from '../../lib/useShortcut';
import { pageTextSelection } from '../diff/viewer/pierreDom';
import { focusedLinesOf } from '../findInFiles/findResultRows';
import { useFindInFilesPanel, type FindInFilesPanel } from '../findInFiles/useFindInFilesPanel';
import { changesDownloadsScope } from '../../app/navigation/downloadsScopes';
import { changesSearchedFiles } from './changesSearchedFiles';
import { keepsFound, type FoundLine } from './changesLineFocus';

interface ChangesFindInFilesOptions {
  workspacePath: string;
  /** The changes the list shows, in its order: what a search reads. */
  changes: readonly PendingChange[];
  /**
   * Selects a change in the list, so its diff shows, then calls `selected`: once any unsaved edits of the diff on
   * screen were settled (`selectAfterLeaving`), or never if the person stayed.
   */
  select: (change: PendingChange, selected: () => void) => void;
  /** The path of the change whose diff shows: a line found in another file stops being marked. */
  shownPath: string | undefined;
  /** Where the diff is drawn: ⇧⌘F searches the text selected there. */
  diff: RefObject<HTMLElement | null>;
}

/**
 * Find in files in Changes (docs/features/find-in-files.md "In Changes"): the pane that takes the list's column while
 * open, as it takes a diff's files column, and the line it opened, which the change's diff shows selected, its
 * matches marked, until another change shows. ⇧⌘F opens it, on the text selected in the diff.
 */
export function useChangesFindInFiles({ workspacePath, changes, select, shownPath, diff }: ChangesFindInFilesOptions): { panel: FindInFilesPanel; found: FoundLine | null } {
  const [open, setOpen] = useState(false);
  const [found, setFound] = useState<FoundLine | null>(null);
  const files = useMemo(() => changesSearchedFiles(changes), [changes]);
  const place = useMemo(() => workspacePlace(workspacePath), [workspacePath]);
  const panel = useFindInFilesPanel({
    place,
    scope: changesDownloadsScope(workspacePath),
    files,
    open,
    setOpen,
    show: (change, at) =>
      select(change, () => setFound(at && { lines: { path: change.path, lines: focusedLinesOf(at.match) }, text: { ...at.text, beforeLine: at.match.beforeLine } })),
  });
  useShortcut(hotkey('findInFiles'), () => {
    // Read before the window is given back, which may draw the diff again.
    const selected = pageTextSelection(diff.current)?.text ?? null;
    runWhileDiffExpanded('findInFiles', () => panel.openOn(selected));
  });
  // Adjusted while rendering: another change shown drops the marks, so coming back leaves its diff where it was.
  if (found && !keepsFound(found, shownPath)) setFound(null);
  return { panel, found };
}
