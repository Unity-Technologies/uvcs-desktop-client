import { describe, expect, it } from 'vitest';
import type { RepositoryFileSearchView } from '../repositoryFiles/repositoryFileSearch';
import type { DownloadRow } from './downloadTree';
import { fieldKeyAction, keyboardStartsIn, resultsKeyAction, treeKeyAction } from './downloadPickerKeys';

const press = (key: string, modified = false) => ({ key, modified });

const view: RepositoryFileSearchView = {
  rows: [
    { path: 'devops/Continuous Delivery.pdf', itemType: 'file', matches: [] },
    { path: 'design/Discovery', itemType: 'directory', matches: [] },
  ],
  loading: false,
  note: null,
  current: true,
};
const noResults: RepositoryFileSearchView = { rows: [], loading: false, note: 'No files match', current: true };

function row(path: string, level = 0): DownloadRow {
  return { path, name: path, level, isDirectory: true, iconType: 'directory', expanded: false, expandable: true, check: false, change: 'none', note: undefined, failure: undefined };
}
const rows = [row('Art'), row('Code'), row('Docs')];

describe('the search field', () => {
  const searching = { searching: true, view, highlighted: 0, treeRows: rows, selected: 'Code' };

  it('types a space, as names hold spaces: "Continuous Delivery"', () => {
    expect(fieldKeyAction(press(' '), searching)).toBeNull();
    expect(fieldKeyAction(press(' '), { ...searching, searching: false })).toBeNull();
  });

  it('types letters', () => {
    expect(fieldKeyAction(press('D'), searching)).toBeNull();
  });

  it('goes into the results with ↓, and into the tree when nothing is typed', () => {
    expect(fieldKeyAction(press('ArrowDown'), searching)).toEqual({ kind: 'focusList' });
    expect(fieldKeyAction(press('ArrowDown'), { ...searching, searching: false })).toEqual({ kind: 'focusList' });
  });

  it('selects the first row going into a tree where none is selected yet', () => {
    expect(fieldKeyAction(press('ArrowDown'), { ...searching, searching: false, selected: '' })).toEqual({ kind: 'focusList', select: 'Art' });
  });

  it('stays when there is no list to go into', () => {
    expect(fieldKeyAction(press('ArrowDown'), { ...searching, view: noResults })).toBeNull();
    expect(fieldKeyAction(press('ArrowDown'), { searching: false, view: noResults, highlighted: 0, treeRows: [], selected: '' })).toBeNull();
  });

  it('shows the highlighted result in the tree on Enter, the first one unless the mouse moved to another', () => {
    expect(fieldKeyAction(press('Enter'), searching)).toEqual({ kind: 'reveal', path: 'devops/Continuous Delivery.pdf' });
    expect(fieldKeyAction(press('Enter'), { ...searching, highlighted: 1 })).toEqual({ kind: 'reveal', path: 'design/Discovery' });
  });

  it('shows nothing on Enter while the results answer an older query', () => {
    expect(fieldKeyAction(press('Enter'), { ...searching, view: { ...view, current: false } })).toBeNull();
  });

  it('leaves a modified key to the field and the window (⌘A selects the text)', () => {
    expect(fieldKeyAction(press('ArrowDown', true), searching)).toBeNull();
  });
});

describe('the search results', () => {
  const state = { highlighted: 0, view, checkable: () => true };

  it('ticks the active result with Space', () => {
    expect(resultsKeyAction(press(' '), { ...state, highlighted: 1 })).toEqual({ kind: 'toggle', path: 'design/Discovery' });
  });

  it("takes Space and does nothing on a result that can't be ticked yet", () => {
    expect(resultsKeyAction(press(' '), { ...state, checkable: () => false })).toEqual({ kind: 'none' });
  });

  it('moves with the arrows, and goes back to the field from the first result', () => {
    expect(resultsKeyAction(press('ArrowDown'), state)).toEqual({ kind: 'highlight', index: 1 });
    expect(resultsKeyAction(press('ArrowDown'), { ...state, highlighted: 1 })).toEqual({ kind: 'highlight', index: 1 });
    expect(resultsKeyAction(press('ArrowUp'), { ...state, highlighted: 1 })).toEqual({ kind: 'highlight', index: 0 });
    expect(resultsKeyAction(press('ArrowUp'), state)).toEqual({ kind: 'focusField' });
  });

  it('sends a letter typed back to the field, with the letter', () => {
    expect(resultsKeyAction(press('x'), state)).toEqual({ kind: 'focusField', typed: 'x' });
    expect(resultsKeyAction(press('x', true), state)).toBeNull();
  });

  it('shows the active result in the tree on Enter', () => {
    expect(resultsKeyAction(press('Enter'), { ...state, highlighted: 1 })).toEqual({ kind: 'reveal', path: 'design/Discovery' });
  });

  it('shows nothing on Enter while the results answer an older query', () => {
    expect(resultsKeyAction(press('Enter'), { ...state, view: { ...view, current: false } })).toBeNull();
  });

  it('goes back to the tree on Esc', () => {
    expect(resultsKeyAction(press('Escape'), state)).toEqual({ kind: 'clearSearch' });
  });

  it('lets other keys through', () => {
    expect(resultsKeyAction(press('Tab'), state)).toBeNull();
  });
});

describe('the tree', () => {
  it('ticks the selected row with Space and opens a folder with →, as a desktop tree does', () => {
    expect(treeKeyAction(press(' '), rows, 'Code', true)).toEqual({ check: 'Code' });
    expect(treeKeyAction(press('ArrowRight'), rows, 'Code', true)).toEqual({ expand: 'Code' });
    expect(treeKeyAction(press('ArrowDown'), rows, 'Code', true)).toEqual({ select: 'Docs' });
  });

  it('goes back to the field from the first row, or when a letter is typed', () => {
    expect(treeKeyAction(press('ArrowUp'), rows, 'Art', true)).toEqual({ focusField: true });
    expect(treeKeyAction(press('d'), rows, 'Code', true)).toEqual({ focusField: true, typed: 'd' });
    expect(treeKeyAction(press('ArrowUp'), rows, 'Code', true)).toEqual({ select: 'Art' });
  });

  it('selects the first row with the first key when none is selected yet, ticking, moving and opening nothing', () => {
    for (const key of [' ', 'ArrowDown', 'ArrowUp', 'ArrowRight', 'End']) {
      expect(treeKeyAction(press(key), rows, '', true)).toEqual({ select: 'Art' });
      expect(treeKeyAction(press(key), rows, '', false)).toEqual({ select: 'Art' });
    }
  });

  it('still sends a letter typed with no row selected to the field', () => {
    expect(treeKeyAction(press('d'), rows, '', true)).toEqual({ focusField: true, typed: 'd' });
  });

  it('lets keys it does not take through with no row selected', () => {
    expect(treeKeyAction(press('Tab'), rows, '', true)).toBeUndefined();
  });

  it('stays in the tree when there is no field above it', () => {
    expect(treeKeyAction(press('ArrowUp'), rows, 'Art', false)).toEqual({ select: 'Art' });
    expect(treeKeyAction(press('d'), rows, 'Code', false)).toBeUndefined();
  });
});

describe('keyboardStartsIn', () => {
  it('starts in the search when it shows as the chooser opens', () => {
    expect(keyboardStartsIn({ searchable: true, opensOnItem: false })).toBe('field');
  });

  it('starts in the tree when the search is not there yet, so nothing else, Cancel, holds the keyboard', () => {
    expect(keyboardStartsIn({ searchable: false, opensOnItem: false })).toBe('tree');
  });

  it('starts in the tree on the item the chooser was opened on', () => {
    expect(keyboardStartsIn({ searchable: true, opensOnItem: true })).toBe('tree');
  });
});
