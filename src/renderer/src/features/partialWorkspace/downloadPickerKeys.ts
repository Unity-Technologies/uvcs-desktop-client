import type { CheckState } from '../../ui/Checkbox';
import type { KeyHint } from '../../ui/KeyHints';
import { downloadKey, type DownloadKeyOutcome, type DownloadRow } from './downloadTree';

/**
 * The keys of a folder chooser (Choose what to download, and the New workspace dialog's folder page): a search field
 * above a tree, the whole tree or, while searching, the tree of what it found. While typing, only the field has the
 * keyboard and no row is active: it types every key, a space too, as names hold spaces, and Enter does nothing. ↓
 * (or Tab) goes into the tree, onto its first row unless one is active already, which shows the tree's own focus. In
 * either tree, ↑↓ move, Space ticks the active row, → and ← open and close folders, ↑ on the first row goes back to
 * the field with no row active, and typing a letter goes back to the field with it. In the tree a search shows, Enter
 * shows the row in the whole tree, the keyboard on it there, and Esc goes back to the search field, empty, the whole
 * tree showing as it was left. Esc in the field empties it too (`SearchField`'s own), the keyboard staying there. A tree
 * never has the keyboard with no active row: it activates its first as it takes the keyboard (`rowActiveOnFocus`).
 */

/** A key as the chooser reads it: its name (`KeyboardEvent.key`), and whether ⌘, Ctrl or Alt was held. */
export interface PickerKey {
  key: string;
  modified: boolean;
}

/** What a key does in the search field. Null: the field types it, a space included, and Enter does nothing. */
export type FieldKeyAction =
  /** Into the tree below: its active row, the first one (`select`) when none is. */
  { kind: 'focusList'; select?: string };

/** The tree below the search field: the one a search shows while searching, else the whole tree. */
interface FieldState {
  rows: readonly Pick<DownloadRow, 'path'>[];
  selected: string;
}

export function fieldKeyAction({ key, modified }: PickerKey, { rows, selected }: FieldState): FieldKeyAction | null {
  if (modified || key !== 'ArrowDown' || rows.length === 0) return null;
  return rows.some((row) => row.path === selected) ? { kind: 'focusList' } : { kind: 'focusList', select: rows[0]!.path };
}

/** A letter, digit or sign that types: one character, no modifier held. Space is the list's own. */
function typedText({ key, modified }: PickerKey): string | undefined {
  return !modified && key.length === 1 && key !== ' ' ? key : undefined;
}

/**
 * Back to the search field: with the letter typed added to the search (`typed`), or from above the first row, which
 * leaves no row active (`deselect`), so only the field looks focused.
 */
export interface FocusField {
  focusField: true;
  typed?: string;
  deselect?: true;
}

/**
 * The tree's keys (`downloadKey`: ↑↓, Page Up and Down, Home, End, → and ←, Space), plus the way back to the field
 * above it, when there is one: ↑ on the first row, or typing. With no row selected yet (the tree reached with Tab),
 * the first key the tree takes selects the first row and does nothing else, so nothing unseen is ticked or skipped.
 */
export function treeKeyAction(
  pressed: PickerKey,
  rows: readonly DownloadRow[],
  selected: string,
  hasField: boolean,
): TreeKeyOutcome | FocusField | undefined {
  const index = rows.findIndex((row) => row.path === selected);
  if (hasField) {
    const typed = typedText(pressed);
    if (typed !== undefined) return { focusField: true, typed };
    if (!pressed.modified && pressed.key === 'ArrowUp' && index === 0) return { focusField: true, deselect: true };
  }
  if (pressed.modified) return undefined;
  const outcome = downloadKey(rows, selected, pressed.key);
  if (outcome && index < 0) return { select: rows[0]!.path };
  // A tick acts on what the row shows (`toggledFrom`), which a search's tree knows better than the whole one.
  if (outcome?.check !== undefined) return { ...outcome, shown: rows[index]!.check };
  return outcome;
}

/** A tree key's outcome (`downloadKey`), with the checkbox the ticked row shows. */
export type TreeKeyOutcome = DownloadKeyOutcome & { shown?: CheckState };

/**
 * Where the keyboard starts as the chooser opens, decided once: in the search when it shows, else in the tree, so
 * nothing else (the dialog's Cancel) holds it and Space can't close the dialog. Opened on an item (Files' menu), in
 * the tree, on that item. A search that shows later (it waits for the branch's head) never takes the keyboard.
 */
export function keyboardStartsIn({ searchable, opensOnItem }: { searchable: boolean; opensOnItem: boolean }): 'field' | 'tree' {
  return searchable && !opensOnItem ? 'field' : 'tree';
}

/** What a key does in the tree a search shows, besides the tree's own keys (`treeKeyAction`). */
/**
 * What a key does in the tree a search shows: a tree key, back to the field, or one of its own, each naming where the
 * keyboard goes: Enter shows the row in the whole tree, the keyboard on it (`tree`); Esc empties the search, the
 * keyboard in the field (`field`).
 */
export type FoundKeyAction = TreeKeyOutcome | FocusField | { reveal: string; focus: 'tree' } | { clearSearch: true; focus: 'field' };

/**
 * The row a tree activates as it takes the keyboard (Tab, ↓ from the field), so there is never a tree with the keyboard
 * and no row showing it: its first, when none is active. Undefined when one is, with no rows, or when a click gave it
 * focus (`byPointer`): the row clicked becomes active, and activating the first would scroll the tree away from it.
 */
export function rowActiveOnFocus(rows: readonly Pick<DownloadRow, 'path'>[], selected: string, { byPointer }: { byPointer: boolean }): string | undefined {
  if (byPointer || rows.length === 0 || rows.some((row) => row.path === selected)) return undefined;
  return rows[0]!.path;
}

/**
 * The tree a search shows takes the tree's keys (`treeKeyAction`), and two of its own: Enter shows the selected row in
 * the whole tree, its folders open, the keyboard on it (once a row is selected), and Esc goes back to the search
 * field, empty (`clearSearch`), the whole tree showing as it was left.
 */
export function foundKeyAction(pressed: PickerKey, rows: readonly DownloadRow[], selected: string): FoundKeyAction | undefined {
  if (!pressed.modified && pressed.key === 'Escape') return { clearSearch: true, focus: 'field' };
  if (!pressed.modified && pressed.key === 'Enter') return rows.some((row) => row.path === selected) ? { reveal: selected, focus: 'tree' } : undefined;
  return treeKeyAction(pressed, rows, selected, true);
}

/**
 * The keys the tree a search shows takes, told under it, the most needed first, as a narrow line drops the last:
 * Enter and Esc don't do there what they do in the whole tree.
 */
export const FOUND_KEY_HINTS: readonly KeyHint[] = [
  { keys: ['up', 'down'], label: 'move' },
  { keys: 'space', label: 'tick' },
  { keys: 'escape', label: 'all folders' },
  { keys: ['left', 'right'], label: 'close or open' },
  { keys: 'enter', label: 'show in all folders' },
];
