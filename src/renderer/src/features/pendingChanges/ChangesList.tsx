import { useVirtualizer } from '@tanstack/react-virtual';
import { useNewValuesEffect } from '../../lib/useNewValuesEffect';
import { useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import type { Changelist, PendingChange } from '@shared/domain/pendingChanges';
import type { MenuEntry } from '../../lib/actions';
import { Arrivals } from '../../lib/arrivals';
import { focusAs } from '../../lib/focusRing';
import { MAIN_FOCUS } from '../../lib/mainFocus';
import { holdBackMenuKeyRelease, isListMenuKey, openContextMenuOf, listRowActionsShown, rowActionsShown, rowShowingSelectionActions, selectionForRowActions, type RowActionsShown } from '../../lib/rowMenu';
import { hotkey } from '../../lib/shortcutRegistry';
import { isModPressed } from '../../lib/shortcuts';
import { focusedKeyOf, selectOnArrow, selectOnClick, singleSelection, type SelectionState } from '../../lib/selection';
import { treeArrowMove } from '../../lib/treeArrowMove';
import { useRowMenuClosedOffScreen } from '../../lib/useRowMenuClosedOffScreen';
import { ActionContextMenu } from '../../ui/menu/ActionContextMenu';
import { RowActionsButton } from '../../ui/menu/RowActionsButton';
import { RowActionsSlotContext } from '../../ui/menu/RowActionsSlot';
import { GroupRowContent, ItemRowContent, type RowActions, type ToggleIncluded } from './ChangeRowContent';
import { indexChangeRows, perRow } from './changeRowIndex';
import { candidatesUnderRow, checkStateOver, spaceToggle } from './changeRowChecks';
import type { ShownChecks } from './checkinSelection';
import { changeTreeArrowRows, LEVEL_INDENT, rowIndent, rowLevel, treeLevel, type RowLevels } from './changeRowLevels';
import { menuTargetOf, rowHasMenu, type ChangeRow } from './changeRows';
import type { PendingLocks } from './locks/pendingLocks';
import { isReviewKey, toggleReviewedFromKey } from '../review/reviewKey';
import { groupReviewStatus, partialReviewCount, type ReviewStatus, type ReviewStatusOf } from '../review/reviewStatus';
import type { ListReview } from '../review/useReviewMode';
import { useChangelistDrop } from './useChangelistDrop';
import styles from './ChangesList.module.css';

const ROW_HEIGHT = 28;
/** `--space-1`. */
const LIST_INSET = 4;
/** A little longer than the row-enter animation. */
const ARRIVAL_WINDOW_MS = 600;
/** Vim-style moves, next to the arrows. */
const LETTER_STEPS: Record<string, number> = { j: 1, k: -1 };

interface ChangesListProps {
  rows: ChangeRow[];
  /** How the rows sit (`rowLevelsOf`): their indents and indent guides. */
  levels: RowLevels;
  selection: SelectionState;
  onSelectionChange: (selection: SelectionState) => void;
  /** The checks of the changes shown (`shownChecksOf`): how a row asks whether a change is checked, and how many are. */
  shownChecks: ShownChecks;
  /** Checks or unchecks what the rows stand for, all at once. */
  onToggleIncluded: ToggleIncluded;
  onToggleCollapsed: (rowKey: string) => void;
  /** Enter or double-click on a change. */
  onOpen: (change: PendingChange) => void;
  /** Dropping changes on a changelist, its header or any row in it; rows only take drops when this is set. */
  onMoveToChangelist?: (changes: PendingChange[], changelist: string | null) => void;
  contextMenu: (selected: PendingChange[]) => MenuEntry[];
  /** A changelist header's menu, and its "…": null for the default changelist. */
  changelistMenu: (changelist: Changelist | null) => MenuEntry[];
  /** Whether a changelist's header shows its "…" (`changelistHasMenu`). */
  hasChangelistMenu: (changelist: Changelist | null) => boolean;
  /** The row's check and R on the selection; outside review mode, no checks or "changed since review" dots, and R turns it on. */
  review: ListReview<PendingChange>;
  locks: PendingLocks;
  /** The Unity `.meta` each asset's row stands for too (`pairPendingMetas`): the row says so. */
  metaOf: (change: PendingChange) => PendingChange | undefined;
}

export function ChangesList({
  rows,
  levels,
  selection,
  onSelectionChange,
  shownChecks,
  onToggleIncluded,
  onToggleCollapsed,
  onOpen,
  onMoveToChangelist,
  contextMenu,
  changelistMenu,
  hasChangelistMenu,
  review,
  locks,
  metaOf,
}: ChangesListProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  // The keyboard moves through every row (`rowKeys`), folders and changelists too, so ← and → can close and open them.
  // Every arrow key renders the list: rows are found by key, never searched for.
  const { changeRows, orderedKeys, rowKeys, rowIndexes } = useMemo(() => indexChangeRows(rows), [rows]);
  // The row keyboard moves go from; Shift extends the selection from the anchor to it. A selection from outside the
  // list (the diff going on to the next file) moves it too.
  const [focusedKey, setFocusedKey] = useState<string | null>(null);
  const focused = focusedKeyOf(focusedKey, selection, (key) => rowIndexes.has(key));
  // Files that just appeared among the changes (saved, created) fade in once.
  const [arrivals] = useState(() => new Arrivals(ARRIVAL_WINDOW_MS));
  const arrived = arrivals.update(orderedKeys, performance.now());
  // Folders or changelists make it a tree for screen readers; otherwise it's a plain list of files.
  const isTree = changeRows.length < rows.length;
  const rowIdPrefix = useId();
  const focusedIndex = focused === null ? -1 : (rowIndexes.get(focused) ?? -1);
  const focusedRow = rows[focusedIndex];
  // A folder's check and mark go over everything in it: worked out once per row, not on every arrow key.
  const candidatesOf = useMemo(() => perRow(candidatesUnderRow), [rows]);
  const checkStateOf = useMemo(() => perRow((row) => checkStateOver(candidatesOf(row), shownChecks.isChosen, { candidates: shownChecks.candidates.length, checked: shownChecks.checked })), [candidatesOf, shownChecks]);
  const reviewStatusOf = useMemo(() => perRow((row) => (review.on ? rowReviewStatus(row, review.statusOf) : null)), [rows, review.on, review.statusOf]);
  const reviewPartialOf = useMemo(() => perRow((row) => (review.on && row.type === 'folder' ? partialReviewCount(row.held, review.statusOf) : null)), [rows, review.on, review.statusOf]);

  // A plain press on a row of a multi-selection keeps the selection until release, so the whole of it can be dragged.
  const narrowOnClick = useRef<string | null>(null);
  // A folder or changelist right-clicked: the menu is for what it holds, not for the files selected elsewhere.
  const menuRow = useRef<ChangeRow | null>(null);

  // Rows of files and folders take stable callbacks, so moving through them re-renders none of them.
  const latest = useRef({ onToggleIncluded, review });
  latest.current = { onToggleIncluded, review };
  const rowActions = useMemo<RowActions>(
    () => ({
      toggleIncluded: (targets, included) => latest.current.onToggleIncluded(targets, included),
      toggleReviewed: (changes) => latest.current.review.toggle(changes),
    }),
    [],
  );

  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => viewportRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 16,
    // The rows keep off the edges above and below them; the virtualizer owns that room, so a row scrolled into view shows whole.
    paddingStart: LIST_INSET,
    paddingEnd: LIST_INSET,
  });
  // The selected row stays in view, however it was selected (the diff going on to the next file); not again as the
  // view shows again, which would pull the list back from where the user scrolled it.
  useNewValuesEffect(() => {
    const index = selection.anchor === null ? undefined : rowIndexes.get(selection.anchor);
    if (index !== undefined) virtualizer.scrollToIndex(index);
  }, [selection.anchor]);

  const selectedChanges = (): PendingChange[] => changeRows.filter((row) => selection.selected.has(row.key)).map((row) => row.item);
  const menuEntries = (): MenuEntry[] => {
    const target = menuTargetOf(menuRow.current);
    switch (target.kind) {
      case 'selection':
        return contextMenu(selectedChanges());
      case 'changes':
        return contextMenu(target.changes);
      case 'changelist':
        return changelistMenu(target.changelist);
    }
  };
  // A row's "…" opens the menu its right click opens: the selection's for a file, what a folder or a header stands for.
  const [actionsMenuFor, setActionsMenuFor] = useState<string | null>(null);
  const actionsRowKey = rowShowingSelectionActions(selection, focused, actionsMenuFor);
  // In the row's line, before its tags and status letter, or a group's count (`RowActionsSlot`): on the selected row, and on hover.
  const actionsShownOn = (row: ChangeRow): RowActionsShown | null => (rowHasMenu(row, hasChangelistMenu) ? listRowActionsShown(row.key === actionsRowKey) : null);
  const actionsButton = (row: ChangeRow): ReactNode => (
    <RowActionsButton
      entries={menuEntries}
      open={actionsMenuFor === row.key}
      onOpenChange={(open) => {
        if (open) menuRow.current = row.type === 'file' ? null : row;
        // A file's menu acts on the selection; a folder's or a header's on what it holds (`menuTargetOf`).
        const selected = open && row.type === 'file' ? selectionForRowActions(selection, row.key) : null;
        if (selected) {
          setFocusedKey(row.key);
          onSelectionChange(selected);
        }
        setActionsMenuFor(open ? row.key : null);
      }}
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        if (viewportRef.current) focusAs(viewportRef.current, 'pointer');
      }}
      shortcut={hotkey('listContextMenu')}
      place="beforeMarks"
    />
  );
  useRowMenuClosedOffScreen(actionsMenuFor, virtualizer.getVirtualItems().map((item) => rows[item.index]!.key), () => setActionsMenuFor(null));
  const { dragProps, dropProps, listDropProps, isInDropTarget } = useChangelistDrop({ rows, selection, onSelectionChange, selectedChanges, onMoveToChangelist });

  const moveSteps = (key: string): number | undefined => {
    const page = Math.max(1, Math.floor((viewportRef.current?.clientHeight ?? 0) / ROW_HEIGHT) - 1);
    const steps: Record<string, number> = { ArrowDown: 1, ArrowUp: -1, PageDown: page, PageUp: -page, Home: -Infinity, End: Infinity };
    return steps[key];
  };

  const moveBy = (step: number, extend: boolean): void => {
    const moved = selectOnArrow(selection, rowKeys, step, extend, focused);
    if (!moved) return;
    setFocusedKey(moved.focused);
    onSelectionChange(moved.state);
    virtualizer.scrollToIndex(rowIndexes.get(moved.focused) ?? -1);
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    const plain = !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey;
    // ⌥↑ ⌥↓ move through the changes of the diff beside the list (`useChangeNavigation`).
    const step = event.altKey ? undefined : (moveSteps(event.key) ?? (plain ? LETTER_STEPS[event.key] : undefined));
    if (step !== undefined) {
      event.preventDefault();
      moveBy(step, event.shiftKey);
    } else if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && plain) {
      const move = treeArrowMove(changeTreeArrowRows(rows), focusedIndex, event.key);
      if (!move) return;
      event.preventDefault();
      if (move.kind === 'toggle') onToggleCollapsed(focusedRow!.key);
      else moveBy(move.step, false);
    } else if (isReviewKey(event)) {
      event.preventDefault();
      toggleReviewedFromKey(review, selectedChanges(), { rows, focusedIndex, moveBy: (step) => moveBy(step, false) });
    } else if (event.key === ' ') {
      event.preventDefault();
      const toggle = spaceToggle(changeRows.filter((row) => selection.selected.has(row.key)), focusedRow, checkStateOf);
      onToggleIncluded(toggle.rows, toggle.include);
    } else if (event.key === 'a' && isModPressed(event)) {
      event.preventDefault();
      onSelectionChange({ selected: new Set(orderedKeys), anchor: orderedKeys[0] ?? null });
    } else if (event.key === 'Enter' && focusedRow) {
      if (focusedRow.type === 'file') onOpen(focusedRow.item);
      else onToggleCollapsed(focusedRow.key);
    } else if (focusedIndex !== -1 && isListMenuKey(event)) {
      // At the focused row, where the browser would open it at the list's middle.
      event.preventDefault();
      openContextMenuOf(document.getElementById(`${rowIdPrefix}-${focusedIndex}`));
    }
  };

  const onRowMouseDown = (row: ChangeRow, event: MouseEvent): void => {
    if (row.type !== 'file') {
      if (event.button !== 0) return;
      // Selected like a file, so the keyboard goes on from it.
      setFocusedKey(row.key);
      onSelectionChange(singleSelection(row.key));
      onToggleCollapsed(row.key);
      return;
    }
    if (event.button === 2 && selection.selected.has(row.key)) return;
    const toggle = isModPressed(event);
    if (event.button === 0 && !event.shiftKey && !toggle && selection.selected.size > 1 && selection.selected.has(row.key)) {
      narrowOnClick.current = row.key;
      return;
    }
    setFocusedKey(row.key);
    onSelectionChange(selectOnClick(selection, row.key, orderedKeys, { shift: event.shiftKey, toggle }));
  };

  const onRowClick = (row: ChangeRow): void => {
    if (narrowOnClick.current !== row.key) return;
    narrowOnClick.current = null;
    setFocusedKey(row.key);
    onSelectionChange(singleSelection(row.key));
  };

  return (
    <ActionContextMenu entries={menuEntries}>
      <div
        ref={viewportRef}
        className={styles.list}
        tabIndex={0}
        role={isTree ? 'tree' : 'listbox'}
        aria-label="Pending changes"
        aria-multiselectable
        aria-activedescendant={focusedIndex === -1 ? undefined : `${rowIdPrefix}-${focusedIndex}`}
        onKeyDown={onKeyDown}
        onKeyUp={holdBackMenuKeyRelease}
        {...listDropProps}
        // From the keyboard, the menu is for the folder or changelist focused; a right-click on a row says which below.
        onContextMenuCapture={() => (menuRow.current = focusedRow && focusedRow.type !== 'file' ? focusedRow : null)}
        {...MAIN_FOCUS}
      >
        <div style={{ height: virtualizer.getTotalSize(), position: 'relative' }}>
          {virtualizer.getVirtualItems().map((item) => {
            const row = rows[item.index]!;
            const actionsShown = actionsShownOn(row);
            return (
              <div
                key={row.key}
                id={`${rowIdPrefix}-${item.index}`}
                role={isTree ? 'treeitem' : 'option'}
                aria-level={isTree ? treeLevel(row, levels) : undefined}
                aria-expanded={row.type === 'file' ? undefined : !row.collapsed}
                aria-selected={selection.selected.has(row.key)}
                className={styles.row}
                data-type={row.type}
                data-selected={selection.selected.has(row.key)}
                data-joins-above={selection.selected.has(row.key) && selection.selected.has(rows[item.index - 1]?.key ?? '')}
                data-joins-below={selection.selected.has(row.key) && selection.selected.has(rows[item.index + 1]?.key ?? '')}
                data-focused={row.key === focused}
                data-arrived={arrived.has(row.key) || undefined}
                data-drop-target={isInDropTarget(row)}
                style={guideStyle(row, levels, item.start)}
                onMouseDown={(event) => onRowMouseDown(row, event)}
                onClick={() => onRowClick(row)}
                onDoubleClick={() => row.type === 'file' && onOpen(row.item)}
                onContextMenu={() => (menuRow.current = row.type === 'file' ? null : row)}
                {...dragProps(row)}
                {...dropProps(row)}
                {...rowActionsShown(actionsShown)}
              >
                <RowActionsSlotContext.Provider value={actionsShown && actionsButton(row)}>
                  {row.type === 'group' ? (
                    <GroupRowContent row={row} checkState={checkStateOf(row)} onToggleIncluded={onToggleIncluded} />
                  ) : (
                    <ItemRowContent
                      row={row}
                      checkState={checkStateOf(row)}
                      reviewStatus={reviewStatusOf(row)}
                      reviewPartial={reviewPartialOf(row)}
                      lock={row.type === 'file' ? locks.get(row.item.path) : undefined}
                      hasMeta={row.item !== undefined && metaOf(row.item) !== undefined}
                      actions={rowActions}
                    />
                  )}
                </RowActionsSlotContext.Provider>
              </div>
            );
          })}
        </div>
      </div>
    </ActionContextMenu>
  );
}

/** Where a row sits, how far in it starts, and the indent guides it draws (`ChangesList.module.css`). */
function guideStyle(row: ChangeRow, levels: RowLevels, top: number): CSSProperties {
  return { top, height: ROW_HEIGHT, '--row-indent': `${rowIndent(row, levels)}px`, '--guide-levels': rowLevel(row, levels), '--level-indent': `${LEVEL_INDENT}px` } as CSSProperties;
}

/** A file's mark, or a folder's once every file in it is reviewed; changelist headers have none. */
function rowReviewStatus(row: ChangeRow, statusOf: ReviewStatusOf<PendingChange>): ReviewStatus | null {
  if (row.type === 'file') return statusOf(row.item);
  return row.type === 'folder' ? groupReviewStatus(row.held, statusOf) : null;
}
