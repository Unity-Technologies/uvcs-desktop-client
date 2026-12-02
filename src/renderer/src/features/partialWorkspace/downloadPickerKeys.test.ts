import { describe, expect, it } from 'vitest';
import type { DownloadRow } from './downloadTree';
import { fieldKeyAction, foundKeyAction, keyboardStartsIn, rowActiveOnFocus, treeKeyAction } from './downloadPickerKeys';

const press = (key: string, modified = false) => ({ key, modified });

function row(path: string, level = 0): DownloadRow {
  return { path, name: path, level, isDirectory: true, iconType: 'directory', expanded: false, expandable: true, check: false, change: 'none', marker: undefined, note: undefined, failure: undefined };
}
const rows = [row('Art'), row('Code'), row('Docs')];

/** The tree a search for "delivery" shows: a folder above, then two items found. */
const found = [
  { path: 'Docs' },
  { path: 'Docs/Delivery checklist.md' },
  { path: 'Docs/Continuous Delivery.md' },
];

describe('the search field', () => {
  const typing = { rows: found, selected: '' };

  it('types a space, as names hold spaces: "Continuous Delivery"', () => {
    expect(fieldKeyAction(press(' '), typing)).toBeNull();
    expect(fieldKeyAction(press(' '), { rows, selected: 'Code' })).toBeNull();
  });

  it('types letters, and Enter does nothing: no row is active while typing', () => {
    expect(fieldKeyAction(press('D'), typing)).toBeNull();
    expect(fieldKeyAction(press('Enter'), typing)).toBeNull();
  });

  it('goes into the tree below with ↓, activating its first row when none is', () => {
    expect(fieldKeyAction(press('ArrowDown'), typing)).toEqual({ kind: 'focusList', select: 'Docs' });
    expect(fieldKeyAction(press('ArrowDown'), { rows: found, selected: 'Docs/Continuous Delivery.md' })).toEqual({ kind: 'focusList' });
    expect(fieldKeyAction(press('ArrowDown'), { rows, selected: 'Code' })).toEqual({ kind: 'focusList' });
  });

  it('stays when there is no tree to go into', () => {
    expect(fieldKeyAction(press('ArrowDown'), { rows: [], selected: '' })).toBeNull();
  });

  it('leaves Esc to the field, which empties itself and keeps the keyboard', () => {
    expect(fieldKeyAction(press('Escape'), typing)).toBeNull();
  });

  it('leaves a modified key to the field and the window (⌘A selects the text)', () => {
    expect(fieldKeyAction(press('ArrowDown', true), typing)).toBeNull();
  });
});

describe('the tree a search shows', () => {
  const foundRows = [row('Docs'), row('Docs/Delivery checklist.md', 1), row('Docs/Continuous Delivery.md', 1)];

  it('ticks the selected row with Space, the field keeping the space it typed before', () => {
    expect(foundKeyAction(press(' '), foundRows, 'Docs/Continuous Delivery.md')).toEqual({ check: 'Docs/Continuous Delivery.md', shown: false });
  });

  it('moves, opens and closes as the whole tree does', () => {
    expect(foundKeyAction(press('ArrowDown'), foundRows, 'Docs')).toEqual({ select: 'Docs/Delivery checklist.md' });
    expect(foundKeyAction(press('ArrowLeft'), foundRows, 'Docs/Delivery checklist.md')).toEqual({ select: 'Docs' });
    expect(foundKeyAction(press('ArrowRight'), foundRows, 'Docs')).toEqual({ expand: 'Docs' });
  });

  it('goes back to the field from the first row with no row active, or with a letter typed', () => {
    expect(foundKeyAction(press('ArrowUp'), foundRows, 'Docs')).toEqual({ focusField: true, deselect: true });
    expect(foundKeyAction(press('x'), foundRows, 'Docs')).toEqual({ focusField: true, typed: 'x' });
  });

  it('shows the selected row in the whole tree on Enter, and nothing with none selected', () => {
    expect(foundKeyAction(press('Enter'), foundRows, 'Docs/Continuous Delivery.md')).toEqual({ reveal: 'Docs/Continuous Delivery.md', focus: 'tree' });
    expect(foundKeyAction(press('Enter'), foundRows, '')).toBeUndefined();
  });

  it('goes back to the search field, emptied, on Esc from a row', () => {
    expect(foundKeyAction(press('Escape'), foundRows, 'Docs/Continuous Delivery.md')).toEqual({ clearSearch: true, focus: 'field' });
  });
});

describe('the tree', () => {
  it('ticks the selected row with Space and opens a folder with →, as a desktop tree does', () => {
    expect(treeKeyAction(press(' '), rows, 'Code', true)).toEqual({ check: 'Code', shown: false });
    expect(treeKeyAction(press(' '), [row('Art'), { ...row('Code'), check: 'mixed' }], 'Code', true)).toEqual({ check: 'Code', shown: 'mixed' });
    expect(treeKeyAction(press('ArrowRight'), rows, 'Code', true)).toEqual({ expand: 'Code' });
    expect(treeKeyAction(press('ArrowDown'), rows, 'Code', true)).toEqual({ select: 'Docs' });
  });

  it('goes back to the field from the first row, or when a letter is typed', () => {
    expect(treeKeyAction(press('ArrowUp'), rows, 'Art', true)).toEqual({ focusField: true, deselect: true });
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

describe('rowActiveOnFocus', () => {
  it('activates the first row of a tree taking the keyboard with none active, so its focus always shows', () => {
    expect(rowActiveOnFocus(rows, '', { byPointer: false })).toBe('Art');
  });

  it('activates nothing when a click gives the tree focus: the row clicked becomes active, and nothing scrolls away from it', () => {
    expect(rowActiveOnFocus(rows, '', { byPointer: true })).toBeUndefined();
  });

  it('keeps the active row, and has nothing to activate in an empty tree', () => {
    expect(rowActiveOnFocus(rows, 'Code', { byPointer: false })).toBeUndefined();
    expect(rowActiveOnFocus([], '', { byPointer: false })).toBeUndefined();
  });
});
