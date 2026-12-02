import { describe, expect, it } from 'vitest';
import type { DownloadTree } from './downloadSelection';
import { initialPicks, withCheckToggled, withExpandToggled, withFoundToggled, withRevealed } from './downloadPicks';

/** Nothing loaded: the root read, with Art and Code in it, Art read too. */
const tree: DownloadTree = {
  items: new Map([
    ['', [{ path: 'Art', isDirectory: true, iconType: 'directory' }, { path: 'Code', isDirectory: true, iconType: 'directory' }]],
    ['Art', [{ path: 'Art/Textures', isDirectory: true, iconType: 'directory' }]],
  ]),
  loadedIn: new Map([['', []]]),
};

describe('initialPicks', () => {
  it('starts with every folder closed and nothing ticked', () => {
    expect(initialPicks()).toEqual({ expanded: new Set(), selected: '', choices: new Map() });
  });

  it('opens on an item with the folders above it open and it selected', () => {
    expect(initialPicks('Art/Textures/ship.png')).toEqual({ expanded: new Set(['Art', 'Art/Textures']), selected: 'Art/Textures/ship.png', choices: new Map() });
  });
});

describe('the search keeps the picks', () => {
  const browsed = withCheckToggled(withExpandToggled(initialPicks(), 'Code'), 'Code', tree);

  it('ticks a result, opening the folders above it, and keeps the row selected and what was ticked', () => {
    const picks = withFoundToggled({ ...browsed, selected: 'Code' }, 'Art/Textures/ship.png', false, tree);
    expect(picks.selected).toBe('Code');
    expect(picks.expanded).toEqual(new Set(['Code', 'Art', 'Art/Textures']));
    expect(picks.choices).toEqual(new Map([['Code', true], ['Art/Textures/ship.png', true]]));
  });

  it('shows a result in the tree, selected, keeping what was ticked and open', () => {
    const picks = withRevealed(browsed, 'Art/Textures');
    expect(picks).toEqual({ expanded: new Set(['Code', 'Art']), selected: 'Art/Textures', choices: browsed.choices });
  });

  it('keeps what else a caller holds with the picks', () => {
    expect(withRevealed({ ...browsed, repository: 'game@local' }, 'Art').repository).toBe('game@local');
  });
});

describe('withExpandToggled', () => {
  it('opens a closed folder and closes an open one', () => {
    const open = withExpandToggled(initialPicks(), 'Art');
    expect(open.expanded).toEqual(new Set(['Art']));
    expect(withExpandToggled(open, 'Art').expanded).toEqual(new Set());
  });
});
