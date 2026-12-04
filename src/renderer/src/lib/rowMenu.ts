import type { KeyboardEvent } from 'react';
import { singleSelection, type SelectionState } from './selection';
import { hotkeys } from './shortcutRegistry';
import { matchesShortcut } from './shortcuts';

/**
 * In a list driven from its filter field (the palette, the branch and workspace pickers, Go to file), the keys that
 * open the highlighted row's actions: Tab, as in the palette, or Shift+F10. Tab moves focus as usual elsewhere.
 */
export function isRowMenuKey(event: KeyboardEvent): boolean {
  return event.key === 'ContextMenu' || hotkeys('rowActions').some((key) => matchesShortcut(event.nativeEvent, key));
}

/** The keys that open a list's context menu at its focused row: the context-menu key, or Shift+F10 (Windows, Linux). */
export function isListMenuKey(event: KeyboardEvent): boolean {
  return event.key === 'ContextMenu' || hotkeys('listContextMenu').some((key) => matchesShortcut(event.nativeEvent, key));
}

/**
 * Keeps the browser from opening the context menu again at the list's middle once the context-menu key comes back up
 * (Windows and Linux send it on release; Shift+F10 on press, which opening the menu at the row already takes).
 */
export function holdBackMenuKeyRelease(event: KeyboardEvent): void {
  if (event.key === 'ContextMenu') event.preventDefault();
}

/** Opens an element's context menu from the keyboard, where a right click on it would. */
export function openContextMenuOf(element: HTMLElement | null): void {
  if (!element) return;
  const bounds = element.getBoundingClientRect();
  element.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: bounds.left + 24, clientY: bounds.bottom - 4 }));
}

/**
 * Whether a row of a list driven from its filter shows its "…" (`RowActionsButton`): on the highlighted row, and on the
 * row whose menu is open while the highlight moves on, so the menu keeps its trigger.
 */
export function showsRowActions(row: { highlighted: boolean; menuOpen: boolean }): boolean {
  return row.highlighted || row.menuOpen;
}

/**
 * When a row shows its "…" (`RowActionsButton`), set on the row: `always` on a table's or a file list's selected row,
 * where a slot's "…" takes its room (the row changes on a click only); `highlighted` on a picker's highlighted result,
 * where it always lies over the row (the highlight follows the pointer, so nothing may move); `onHover` on the other
 * rows, shown on hover, focus or while its menu is open. None for a row without one.
 */
export type RowActionsShown = 'always' | 'highlighted' | 'onHover';

export function rowActionsShown(shown: RowActionsShown | null): { 'data-row-actions'?: RowActionsShown } {
  return shown === null ? {} : { 'data-row-actions': shown };
}

/** Marks what fades under a row's "…": the row's content, never the row itself, whose highlight must stay whole. */
export const ROW_CONTENT = { 'data-row-content': '' } as const;

/** Marks the name a list of files' "…" lies over (`RowActionsSlot`), which fades under it while it shows. */
export const ROW_NAME = { 'data-row-name': '' } as const;

/**
 * When a row of a table or a list of files shows its "…": always on the row the selection's actions stand on
 * (`rowShowingSelectionActions`), so it can be found after a click; on hover on every other row.
 */
export function listRowActionsShown(standsForSelection: boolean): RowActionsShown {
  return standsForSelection ? 'always' : 'onHover';
}

/**
 * The row of a table whose "…" shows: the selected row the keyboard is on, else the selection's anchor, so it stands
 * where the selection's actions act; the one whose menu is open while it is. None when nothing selected is focused or
 * anchored. Another row's "…" shows on hover (`listRowActionsShown`) and selects that row first (`selectionForRowActions`).
 */
export function rowShowingSelectionActions(selection: SelectionState, focused: string | null, menuOpenFor: string | null): string | null {
  if (menuOpenFor !== null) return menuOpenFor;
  if (focused !== null && selection.selected.has(focused)) return focused;
  if (selection.anchor !== null && selection.selected.has(selection.anchor)) return selection.anchor;
  return null;
}

/**
 * The selection a row's "…" acts on as its menu opens: a row outside the selection (its "…" shown on hover) becomes the
 * selection, as a right click on it makes it; a row inside keeps the whole selection, so the menu acts on all of it.
 * Null when it stays as it is.
 */
export function selectionForRowActions(selection: SelectionState, key: string): SelectionState | null {
  return selection.selected.has(key) ? null : singleSelection(key);
}
