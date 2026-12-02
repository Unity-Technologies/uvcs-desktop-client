import type { KeyHint } from '../../ui/KeyHints';
import type { RepositoryFileSearchView } from '../repositoryFiles/repositoryFileSearch';
import { downloadKey, type DownloadKeyOutcome, type DownloadRow } from './downloadTree';

/**
 * The keys of a folder chooser (Choose what to download, and the New workspace dialog's folder page): a search field
 * above a list, the tree or, while searching, what the search found. The field types (a space too, as names hold
 * spaces); ↓ or Tab goes into the list. In the list, ↑↓ move, Space ticks the active row, → and ← open and close
 * folders, ↑ on the first row goes back to the field, and typing a letter goes back to the field with it.
 */

/** A key as the chooser reads it: its name (`KeyboardEvent.key`), and whether ⌘, Ctrl or Alt was held. */
export interface PickerKey {
  key: string;
  modified: boolean;
}

/** What a key does in the search field. Null: the field types it, a space included. */
export type FieldKeyAction =
  /** Into the list: the highlighted result, or the tree's selected row, the first one (`select`) when none is. */
  | { kind: 'focusList'; select?: string }
  /** Enter on a search: it clears and the tree shows the result, selected, with the folders above it open. */
  | { kind: 'reveal'; path: string };

/** What the search field holds below it: the search's results, or the tree when nothing is typed. */
interface FieldState {
  searching: boolean;
  view: RepositoryFileSearchView;
  highlighted: number;
  treeRows: readonly Pick<DownloadRow, 'path'>[];
  selected: string;
}

export function fieldKeyAction({ key, modified }: PickerKey, { searching, view, highlighted, treeRows, selected }: FieldState): FieldKeyAction | null {
  if (modified) return null;
  if (key === 'ArrowDown' && searching && view.rows.length > 0) return { kind: 'focusList' };
  if (key === 'ArrowDown' && !searching && treeRows.length > 0) {
    return treeRows.some((row) => row.path === selected) ? { kind: 'focusList' } : { kind: 'focusList', select: treeRows[0]!.path };
  }
  const path = view.rows[Math.min(highlighted, view.rows.length - 1)]?.path;
  if (key === 'Enter' && searching && view.current && path !== undefined) return { kind: 'reveal', path };
  return null;
}

/** What a key does in the list, the results' or the tree's: the field takes the keyboard back for typing and above the first row. */
export type ListKeyAction =
  | { kind: 'highlight'; index: number }
  | { kind: 'toggle'; path: string }
  | { kind: 'reveal'; path: string }
  /** Back to the field, the letter typed added to the search when there is one. */
  | { kind: 'focusField'; typed?: string }
  /** Esc in the results: the search clears and the tree shows again, as it was. */
  | { kind: 'clearSearch' }
  /** A key the list takes and does nothing with (Space on a result that can't be ticked yet). */
  | { kind: 'none' };

/** A letter, digit or sign that types: one character, no modifier held. Space is the list's own. */
function typedText({ key, modified }: PickerKey): string | undefined {
  return !modified && key.length === 1 && key !== ' ' ? key : undefined;
}

interface ResultsState {
  highlighted: number;
  view: RepositoryFileSearchView;
  /** Whether a result's checkbox can be ticked now (`downloadSearchRow` is `check`). */
  checkable: (path: string) => boolean;
}

export function resultsKeyAction(pressed: PickerKey, { highlighted, view, checkable }: ResultsState): ListKeyAction | null {
  const typed = typedText(pressed);
  if (typed !== undefined) return { kind: 'focusField', typed };
  if (pressed.modified) return null;
  const count = view.rows.length;
  const at = Math.min(Math.max(0, highlighted), count - 1);
  const path = view.rows[at]?.path;
  switch (pressed.key) {
    case 'ArrowDown':
      return count > 0 ? { kind: 'highlight', index: Math.min(count - 1, at + 1) } : null;
    case 'ArrowUp':
      return at <= 0 ? { kind: 'focusField' } : { kind: 'highlight', index: at - 1 };
    case ' ':
      if (path === undefined) return { kind: 'none' };
      return checkable(path) ? { kind: 'toggle', path } : { kind: 'none' };
    case 'Enter':
      // Only a result that answers what's typed, never one of a query typed past.
      return path !== undefined && view.current ? { kind: 'reveal', path } : null;
    case 'Escape':
      return { kind: 'clearSearch' };
    default:
      return null;
  }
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
): DownloadKeyOutcome | { focusField: true; typed?: string } | undefined {
  const index = rows.findIndex((row) => row.path === selected);
  if (hasField) {
    const typed = typedText(pressed);
    if (typed !== undefined) return { focusField: true, typed };
    if (!pressed.modified && pressed.key === 'ArrowUp' && index === 0) return { focusField: true };
  }
  if (pressed.modified) return undefined;
  const outcome = downloadKey(rows, selected, pressed.key);
  if (outcome && index < 0) return { select: rows[0]!.path };
  return outcome;
}

/**
 * Where the keyboard starts as the chooser opens, decided once: in the search when it shows, else in the tree, so
 * nothing else (the dialog's Cancel) holds it and Space can't close the dialog. Opened on an item (Files' menu), in
 * the tree, on that item. A search that shows later (it waits for the branch's head) never takes the keyboard.
 */
export function keyboardStartsIn({ searchable, opensOnItem }: { searchable: boolean; opensOnItem: boolean }): 'field' | 'tree' {
  return searchable && !opensOnItem ? 'field' : 'tree';
}

/** The keys the results take, told under them: Space and Enter don't do there what they do in other searches. */
export const RESULTS_KEY_HINTS: readonly KeyHint[] = [
  { keys: ['up', 'down'], label: 'move' },
  { keys: 'space', label: 'tick' },
  { keys: 'enter', label: 'show in folders' },
  { keys: 'escape', label: 'back to folders' },
];
