import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => (await import('../testing/fakeWindow')).setPlatform('win32'));

import { holdBackMenuKeyRelease, isListMenuKey, isRowMenuKey, listRowActionsShown, rowActionsShown, selectionForRowActions, rowShowingSelectionActions, showsRowActions } from './rowMenu';
import type { SelectionState } from './selection';

/** A key press as React hands it to a list's handler. */
function press(key: string, modifiers: { shiftKey?: boolean } = {}): ReactKeyboardEvent & { defaultPrevented: boolean } {
  const nativeEvent = { key, code: '', shiftKey: false, altKey: false, ctrlKey: false, metaKey: false, ...modifiers };
  const event = {
    ...nativeEvent,
    nativeEvent,
    defaultPrevented: false,
    preventDefault: () => void (event.defaultPrevented = true),
  };
  return event as unknown as ReactKeyboardEvent & { defaultPrevented: boolean };
}

describe('the keys that open a list row’s menu', () => {
  it('are the context-menu key and Shift+F10', () => {
    expect(isListMenuKey(press('ContextMenu'))).toBe(true);
    expect(isListMenuKey(press('F10', { shiftKey: true }))).toBe(true);
    expect(isListMenuKey(press('F10'))).toBe(false);
    expect(isListMenuKey(press('Tab'))).toBe(false);
  });

  it('add Tab in a list driven from its filter field, as in the palette', () => {
    expect(isRowMenuKey(press('Tab'))).toBe(true);
    expect(isRowMenuKey(press('F10', { shiftKey: true }))).toBe(true);
    expect(isRowMenuKey(press('ContextMenu'))).toBe(true);
    expect(isRowMenuKey(press('Tab', { shiftKey: true }))).toBe(false);
  });

  it('keep the context-menu key’s release from opening the menu a second time', () => {
    const release = press('ContextMenu');
    const otherRelease = press('F10', { shiftKey: true });

    holdBackMenuKeyRelease(release);
    holdBackMenuKeyRelease(otherRelease);

    expect([release.defaultPrevented, otherRelease.defaultPrevented]).toEqual([true, false]);
  });
});

describe('the "…" on a row of a list driven from its filter', () => {
  it('shows on the highlighted row, and on the row whose menu is open once the highlight moves on', () => {
    expect(showsRowActions({ highlighted: true, menuOpen: false })).toBe(true);
    expect(showsRowActions({ highlighted: false, menuOpen: true })).toBe(true);
    expect(showsRowActions({ highlighted: false, menuOpen: false })).toBe(false);
  });
});

describe('the "…" of a table', () => {
  const selection = (selected: string[], anchor: string | null = selected[0] ?? null): SelectionState => ({ selected: new Set(selected), anchor });

  it('shows on the selected row the keyboard is on', () => {
    expect(rowShowingSelectionActions(selection(['a', 'b', 'c'], 'a'), 'c', null)).toBe('c');
  });

  it('shows on the anchor while the focused row is not selected (⌘-clicked out of the selection)', () => {
    expect(rowShowingSelectionActions(selection(['a', 'b'], 'a'), 'c', null)).toBe('a');
  });

  it('shows on no row while nothing is selected', () => {
    expect(rowShowingSelectionActions(selection([]), 'c', null)).toBeNull();
    expect(rowShowingSelectionActions(selection(['b'], 'a'), null, null)).toBeNull();
  });

  it('stays on the row whose menu is open', () => {
    expect(rowShowingSelectionActions(selection(['a']), 'a', 'b')).toBe('b');
  });
});

describe('how a row says when its "…" shows', () => {
  it('marks the row only when it has one', () => {
    expect(rowActionsShown('always')).toEqual({ 'data-row-actions': 'always' });
    expect(rowActionsShown('onHover')).toEqual({ 'data-row-actions': 'onHover' });
    expect(rowActionsShown(null)).toEqual({});
  });
});

describe('when a row of a table or a list of files shows its "…"', () => {
  it('always on the row the selection\'s actions stand on, on hover on the others', () => {
    expect(listRowActionsShown(true)).toBe('always');
    expect(listRowActionsShown(false)).toBe('onHover');
  });
});

describe('the selection a row\'s "…" acts on', () => {
  const selection = { selected: new Set(['a', 'b']), anchor: 'a' };

  it('becomes the row when it is outside the selection, as a right click on it makes it', () => {
    expect(selectionForRowActions(selection, 'c')).toEqual({ selected: new Set(['c']), anchor: 'c' });
  });

  it('stays the whole selection when the row is in it', () => {
    expect(selectionForRowActions(selection, 'b')).toBeNull();
  });
});
