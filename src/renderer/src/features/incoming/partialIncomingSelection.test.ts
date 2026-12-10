import { describe, expect, it } from 'vitest';
import type { PartialIncomingItem } from '@shared/domain/incoming';
import { partialItemKey } from './partialIncomingItems';
import { countCalls } from '@shared/testing/countCalls';
import type { UpdateConflict } from '@shared/domain/incoming';
import { canUpdateSelection, mergedItems, partialGroupCheckState, partialItemChecked, partialUpdateButton, partialUpdateMerges, partialUpdateMessage, partialUpdateSelection, withItemsChecked, type PartialMerges } from './partialIncomingSelection';

const item = (kind: PartialIncomingItem['kind'], path: string, extra: Partial<PartialIncomingItem> = {}): PartialIncomingItem => ({
  kind,
  path,
  isDirectory: false,
  conflict: false,
  loadedRevisionId: kind === 'added' ? null : 1,
  headRevisionId: kind === 'removed' ? null : 2,
  ...extra,
});

const uncheckedOf = (...items: PartialIncomingItem[]): ReadonlySet<string> => new Set(items.map(partialItemKey));

/** No file is merged: every conflict keeps its local version. */
const NO_MERGES: PartialMerges = { mergeable: new Set(), resolutions: {} };
const KEEP_YOURS = { choice: 'destination' } as const;
const mergesOf = (mergeable: string[], pending: string[] = []): PartialMerges => ({
  mergeable: new Set(mergeable),
  resolutions: Object.fromEntries(mergeable.filter((path) => !pending.includes(path)).map((path) => [path, KEEP_YOURS])),
});

describe('checking items', () => {
  const ship = item('changed', 'Code/Ship.cs');
  const hull = item('changed', 'Code/Hull.cs');

  it('starts with every item checked', () => {
    expect(partialItemChecked(ship, new Set())).toBe(true);
    expect(partialGroupCheckState([ship, hull], new Set())).toBe(true);
  });

  it('says a group is mixed when some of its items are unchecked, and unchecked when all are', () => {
    expect(partialGroupCheckState([ship, hull], uncheckedOf(ship))).toBe('mixed');
    expect(partialGroupCheckState([ship, hull], uncheckedOf(ship, hull))).toBe(false);
  });

  it('unchecks and checks items again without changing the set it was given', () => {
    const unchecked = withItemsChecked(new Set(), [ship, hull], false);
    expect(partialGroupCheckState([ship, hull], unchecked)).toBe(false);
    expect(partialItemChecked(ship, withItemsChecked(unchecked, [ship], true))).toBe(true);
    expect(unchecked.size).toBe(2);
  });

  it('keeps a removed and an added item at one path apart', () => {
    const removed = item('removed', 'Art/logo.png');
    const added = item('added', 'Art/logo.png');
    expect(partialItemChecked(added, uncheckedOf(removed))).toBe(true);
  });
});

describe('partialUpdateSelection', () => {
  it('names no path when every item is checked: the update brings them all', () => {
    const items = [item('changed', 'Code/Ship.cs'), item('added', 'Art/new.png')];
    expect(partialUpdateSelection(items, new Set())).toEqual({ paths: 'all', brought: items });
  });

  it('brings nothing when nothing is checked', () => {
    const ship = item('changed', 'Code/Ship.cs');
    expect(partialUpdateSelection([ship], uncheckedOf(ship))).toEqual({ paths: [], brought: [] });
  });

  it('updates a changed or removed item by its own path', () => {
    const ship = item('changed', 'Code/Ship.cs');
    const gone = item('removed', 'Old/gone.txt');
    const other = item('changed', 'Art/sky.png');
    expect(partialUpdateSelection([ship, gone, other], uncheckedOf(other))).toEqual({ paths: ['Code/Ship.cs', 'Old/gone.txt'], brought: [ship, gone] });
  });

  it('updates an added item through its parent folder, which brings what else changed under it', () => {
    const hull = item('added', 'Code/Hull.cs');
    const ship = item('changed', 'Code/Ship.cs');
    const sky = item('changed', 'Art/sky.png');
    expect(partialUpdateSelection([hull, ship, sky], uncheckedOf(ship, sky))).toEqual({ paths: ['Code'], brought: [hull, ship] });
  });

  it('brings everything when an added item sits at the top of the workspace', () => {
    const readme = item('added', 'README.md');
    const sky = item('changed', 'Art/sky.png');
    expect(partialUpdateSelection([readme, sky], uncheckedOf(sky))).toEqual({ paths: 'all', brought: [readme, sky] });
  });

  it('updates a moved item at its loaded path and in the folder it moves into', () => {
    const moved = item('moved', 'Art/Ships/hull.png', { oldPath: 'Textures/hull.png' });
    const sky = item('changed', 'Art/sky.png');
    const ui = item('changed', 'UI/menu.png');
    expect(partialUpdateSelection([moved, sky, ui], uncheckedOf(sky, ui))).toEqual({ paths: ['Art/Ships', 'Textures/hull.png'], brought: [moved] });
  });

  it('finds an item inside a folder the head moved at the folder\'s loaded path', () => {
    const folder = item('moved', 'Game/Code', { oldPath: 'Code', isDirectory: true });
    const ship = item('changed', 'Game/Code/Ship.cs');
    const sky = item('changed', 'Art/sky.png');
    expect(partialUpdateSelection([folder, ship, sky], uncheckedOf(folder, sky))).toEqual({ paths: ['Code/Ship.cs'], brought: [ship] });
  });

  it('passes only the outermost of nested paths', () => {
    const added = item('added', 'Code/Ships/Hull.cs');
    const ship = item('changed', 'Code/Ships/Ship.cs');
    const engine = item('changed', 'Code/Ships/Parts/Engine.cs');
    const sky = item('changed', 'Art/sky.png');
    expect(partialUpdateSelection([added, ship, engine, sky], uncheckedOf(sky))).toEqual({ paths: ['Code/Ships'], brought: [added, ship, engine] });
  });

  it('names no path when the paths asked for bring every item anyway', () => {
    const hull = item('added', 'Code/Hull.cs');
    const ship = item('changed', 'Code/Ship.cs');
    expect(partialUpdateSelection([hull, ship], uncheckedOf(ship))).toEqual({ paths: 'all', brought: [hull, ship] });
  });

  it('does not take a folder for one whose name it starts', () => {
    const ship = item('changed', 'Code/Ship.cs');
    const tool = item('changed', 'CodeGen/Tool.cs');
    expect(partialUpdateSelection([ship, tool], uncheckedOf(tool))).toEqual({ paths: ['Code/Ship.cs'], brought: [ship] });
  });

  it('brings everything when an item moves to the top of the workspace', () => {
    const moved = item('moved', 'Ship.cs', { oldPath: 'Code/Ship.cs' });
    const sky = item('changed', 'Art/sky.png');
    expect(partialUpdateSelection([moved, sky], uncheckedOf(sky))).toEqual({ paths: 'all', brought: [moved, sky] });
  });

  it('updates a moved item whose loaded path is unknown through the folder it moves into', () => {
    const moved = item('moved', 'Code/New/Ship.cs');
    const sky = item('changed', 'Art/sky.png');
    expect(partialUpdateSelection([moved, sky], uncheckedOf(sky))).toEqual({ paths: ['Code/New'], brought: [moved] });
  });

  it('updates a removed item inside a folder the head moved at the path it has in the workspace', () => {
    const folder = item('moved', 'Game/Art', { oldPath: 'Art', isDirectory: true });
    const gone = item('removed', 'Art/old.png');
    const ship = item('changed', 'Code/Ship.cs');
    expect(partialUpdateSelection([folder, gone, ship], uncheckedOf(folder, ship))).toEqual({ paths: ['Art/old.png'], brought: [gone] });
  });

  it('updates an item added in an added folder through the folder the workspace already has', () => {
    const ai = item('added', 'Code/AI', { isDirectory: true });
    const brain = item('added', 'Code/AI/Brain.cs');
    const ship = item('changed', 'Code/Ship.cs');
    const sky = item('changed', 'Art/sky.png');
    expect(partialUpdateSelection([ai, brain, ship, sky], uncheckedOf(ai, ship, sky))).toEqual({ paths: ['Code'], brought: [ai, brain, ship] });
  });
});

describe('partialUpdateMessage', () => {
  const message = (items: PartialIncomingItem[], unchecked: ReadonlySet<string> = new Set(), merges = NO_MERGES): string =>
    partialUpdateMessage('/main/task', partialUpdateSelection(items, unchecked), unchecked, merges);

  it('counts what updating brings from the branch', () => {
    expect(message([item('changed', 'Code/Ship.cs'), item('added', 'Art/new.png')])).toBe('Updating brings 2 items from task.');
  });

  it('counts only the checked items, and names unchecked ones a folder update brings along', () => {
    const ship = item('changed', 'Code/Ship.cs');
    const sky = item('changed', 'Art/sky.png');
    expect(message([ship, sky], uncheckedOf(sky))).toBe('Updating brings 1 item from task.');
    const hull = item('added', 'Code/Hull.cs');
    expect(message([hull, ship, sky], uncheckedOf(ship, sky))).toBe('Updating brings 2 items from task. It also brings 1 item you unchecked, in a folder that updates as a whole.');
  });

  it('says a conflict keeps the local version', () => {
    const items = [item('changed', 'Code/Ship.cs'), item('changed', 'Art/sky.png', { conflict: true })];
    expect(message(items)).toBe('Updating brings 1 item from task. 1 item you changed keeps your version until you check it in, shelve it or undo it.');
    const conflicts = [item('changed', 'Code/Ship.cs', { conflict: true }), item('changed', 'Art/sky.png', { conflict: true })];
    expect(message(conflicts)).toBe('2 items you changed keep your version until you check them in, shelve them or undo them.');
  });

  it('says an unchecked conflict a folder update brings along keeps the local version', () => {
    const hull = item('added', 'Code/Hull.cs');
    const ship = item('changed', 'Code/Ship.cs', { conflict: true });
    const sky = item('changed', 'Art/sky.png');
    expect(message([hull, ship, sky], uncheckedOf(ship, sky))).toBe(
      'Updating brings 1 item from task. 1 item you changed keeps your version until you check it in, shelve it or undo it.',
    );
  });

  it('says which files it merges still need a decision, then that they are merged', () => {
    const items = [item('changed', 'Code/Ship.cs'), item('changed', 'Code/Player.cs', { conflict: true }), item('changed', 'Code/Enemy.cs', { conflict: true })];
    const both = ['Code/Player.cs', 'Code/Enemy.cs'];
    expect(message(items, new Set(), mergesOf(both, both))).toBe('Updating brings 1 item from task. 2 files you changed also changed on task. Merge them to update.');
    expect(message(items, new Set(), mergesOf(both, ['Code/Enemy.cs']))).toBe('Updating brings 1 item from task. 1 of 2 conflicts with your changes still needs merging.');
    expect(message(items, new Set(), mergesOf(both))).toBe('Updating brings 1 item from task. All 2 files are merged. Update to apply them.');
  });

  it('says a conflict it cannot merge keeps the local version beside those it merges', () => {
    const items = [item('changed', 'Code/Player.cs', { conflict: true }), item('moved', 'Code/Old.cs', { conflict: true, oldPath: 'Old.cs' })];
    expect(message(items, new Set(), mergesOf(['Code/Player.cs']))).toBe(
      'The file is merged. Update to apply it. 1 item you changed keeps your version until you check it in, shelve it or undo it.',
    );
  });

  it('leaves out the merges of conflicts left unchecked', () => {
    const player = item('changed', 'Code/Player.cs', { conflict: true });
    const sky = item('changed', 'Art/sky.png');
    expect(message([player, sky], uncheckedOf(player), mergesOf(['Code/Player.cs'], ['Code/Player.cs']))).toBe('Updating brings 1 item from task.');
  });

  it('asks to check items when none is', () => {
    const ship = item('changed', 'Code/Ship.cs');
    expect(message([ship], uncheckedOf(ship))).toBe('Check the items to bring.');
  });
});

describe('canUpdateSelection', () => {
  it('updates when an item it brings does not conflict, even one a folder brings along', () => {
    const hull = item('added', 'Code/Hull.cs', { conflict: true });
    const ship = item('changed', 'Code/Ship.cs');
    const sky = item('changed', 'Art/sky.png');
    expect(canUpdateSelection(partialUpdateSelection([hull, ship, sky], uncheckedOf(ship)), NO_MERGES)).toBe(true);
  });

  it('does not update when every item it brings conflicts, or none is checked', () => {
    const ship = item('changed', 'Code/Ship.cs', { conflict: true });
    const sky = item('changed', 'Art/sky.png');
    expect(canUpdateSelection(partialUpdateSelection([ship, sky], uncheckedOf(sky)), NO_MERGES)).toBe(false);
    expect(canUpdateSelection(partialUpdateSelection([ship, sky], uncheckedOf(ship, sky)), NO_MERGES)).toBe(false);
  });

  it('updates to apply the merges once every file it merges is decided, even when it brings nothing else', () => {
    const player = item('changed', 'Code/Player.cs', { conflict: true });
    const sky = item('changed', 'Art/sky.png');
    const selection = partialUpdateSelection([player, sky], uncheckedOf(sky));
    expect(canUpdateSelection(selection, mergesOf(['Code/Player.cs'], ['Code/Player.cs']))).toBe(false);
    expect(canUpdateSelection(selection, mergesOf(['Code/Player.cs']))).toBe(true);
  });

  it('waits for a file it merges that a folder brings along unchecked', () => {
    const hull = item('added', 'Code/Hull.cs');
    const player = item('changed', 'Code/Player.cs', { conflict: true });
    const sky = item('changed', 'Art/sky.png');
    const selection = partialUpdateSelection([hull, player, sky], uncheckedOf(player, sky));
    expect(mergedItems(selection, mergesOf(['Code/Player.cs']))).toEqual([player]);
    expect(canUpdateSelection(selection, mergesOf(['Code/Player.cs'], ['Code/Player.cs']))).toBe(false);
  });
});

describe('partialUpdateSelection at scale', () => {
  it('compares paths a few times per item, not once per pair of items', () => {
    const items = Array.from({ length: 3000 }, (_, index) => item(index % 3 === 0 ? 'added' : 'changed', `Folder${index % 301}/File${index}.cs`));
    const unchecked = uncheckedOf(...items.filter((_, index) => index % 2 === 0));
    const { result, calls } = countCalls(String.prototype, 'startsWith', () => partialUpdateSelection(items, unchecked));
    expect(result.brought.length).toBeGreaterThan(unchecked.size);
    expect(calls).toBeLessThan(items.length * 3);
  });
});

describe('partialUpdateButton', () => {
  const player = item('changed', 'Code/Player.cs', { conflict: true });
  const sky = item('changed', 'Art/sky.png');

  it('updates the workspace when nothing it brings is merged', () => {
    expect(partialUpdateButton(partialUpdateSelection([sky], new Set()), NO_MERGES)).toEqual({ label: 'Update workspace', enabled: true });
  });

  it('applies the merges it brings, once every one is decided', () => {
    const selection = partialUpdateSelection([player, sky], new Set());
    expect(partialUpdateButton(selection, mergesOf(['Code/Player.cs'], ['Code/Player.cs']))).toEqual({ label: 'Update and apply merges', enabled: false });
    expect(partialUpdateButton(selection, mergesOf(['Code/Player.cs']))).toEqual({ label: 'Update and apply merges', enabled: true });
  });

  it('shows none when the update would only bring conflicts it leaves alone', () => {
    expect(partialUpdateButton(partialUpdateSelection([player, sky], uncheckedOf(sky)), NO_MERGES)).toBeNull();
  });
});

describe('partialUpdateMerges', () => {
  const conflictOf = (path: string): UpdateConflict => ({ path, isBinary: false, baseRevisionId: 1, incomingRevisionId: 2, repository: 'game@local' });

  it('merges only the conflicts the update brings, with their decisions', () => {
    const player = item('changed', 'Code/Player.cs', { conflict: true });
    const enemy = item('changed', 'Code/Enemy.cs', { conflict: true });
    const selection = partialUpdateSelection([player, enemy, item('changed', 'Art/sky.png')], uncheckedOf(enemy));
    const merges = mergesOf(['Code/Player.cs', 'Code/Enemy.cs']);
    expect(partialUpdateMerges(selection, merges, [conflictOf('Code/Player.cs'), conflictOf('Code/Enemy.cs')])).toEqual({
      conflicts: [conflictOf('Code/Player.cs')],
      resolutions: { 'Code/Player.cs': KEEP_YOURS },
    });
  });
});
