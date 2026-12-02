import { describe, expect, it } from 'vitest';
import type { TreeItem } from '@shared/domain/explorer';
import type { ItemType } from '@shared/domain/pendingChanges';
import { newWorkspaceFormOf, newWorkspaceStep, type NewWorkspaceFormInput } from './newWorkspaceForm';
import { toggled } from '../../../features/partialWorkspace/downloadSelection';
import { downloadRows } from '../../../features/partialWorkspace/downloadTree';
import {
  bulkPick,
  canCreatePicked,
  MIN_PICK_PAGE_HEIGHT,
  pickedPaths,
  pickPageDescription,
  pickPageHeight,
  picksFor,
  pickSummary,
  pickTreeOf,
  type FolderPicks,
} from './pickFolders';

function item(path: string, itemType: ItemType): TreeItem {
  const name = path.slice(path.lastIndexOf('/') + 1);
  return { path, name, itemType, size: 0, date: '', isPrivate: false, isCheckedOut: false, changeset: 1, branch: '/main', owner: '', revisionId: 1, parentRevisionId: -1, repository: 'game@local', itemId: 1 };
}
const folder = (path: string): TreeItem => item(path, 'directory');
const file = (path: string): TreeItem => item(path, 'file');

/** /main of a small game: the root and Art read, Code not opened yet. */
const listings = new Map<string, TreeItem[]>([
  ['', [folder('Art'), folder('Code'), file('README.md')]],
  ['Art', [folder('Art/Textures'), file('Art/ship.fbx')]],
]);
const tree = pickTreeOf(listings);

describe('pickTreeOf', () => {
  it('starts with nothing ticked: a new workspace holds nothing', () => {
    const rows = downloadRows(tree, new Map(), new Set(['Art']), new Map());
    expect(rows.map((row) => [row.path, row.check])).toEqual([
      ['Art', false],
      ['Art/Textures', false],
      ['Art/ship.fbx', false],
      ['Code', false],
      ['README.md', false],
    ]);
  });

  it('shows a folder read, with items, as ready to open, and one not read yet as one that may hold some', () => {
    const rows = downloadRows(tree, new Map(), new Set(), new Map());
    expect(rows.map((row) => [row.path, row.expandable])).toEqual([
      ['Art', true],
      ['Code', true],
      ['README.md', false],
    ]);
  });
});

describe('pickedPaths', () => {
  it('sends nothing until something is ticked', () => {
    expect(pickedPaths(tree, new Map())).toEqual([]);
  });

  it('sends a folder ticked whole as one path, opened or not, and a file as itself', () => {
    let choices = toggled('Code', tree, new Map());
    choices = toggled('Art', tree, choices);
    choices = toggled('README.md', tree, choices);
    expect(pickedPaths(tree, choices)).toEqual(['Art', 'Code', 'README.md']);
  });

  it('sends only the items ticked in a folder partly picked', () => {
    const choices = toggled('Art/ship.fbx', tree, new Map());
    expect(pickedPaths(tree, choices)).toEqual(['Art/ship.fbx']);
  });

  it('sends each top item when everything is selected, the root never', () => {
    expect(pickedPaths(tree, bulkPick(tree, new Map())!.choices)).toEqual(['Art', 'Code', 'README.md']);
  });

  it('keeps Unicode names and spaces as they are', () => {
    const named = pickTreeOf(new Map([['', [folder('Ñandú Art'), file('läsmig.txt')]]]));
    const choices = toggled('läsmig.txt', named, toggled('Ñandú Art', named, new Map()));
    expect(pickedPaths(named, choices)).toEqual(['Ñandú Art', 'läsmig.txt']);
  });
});

describe('bulkPick', () => {
  it('offers Select all while nothing is ticked, which ticks everything', () => {
    const pick = bulkPick(tree, new Map());
    expect(pick?.label).toBe('Select all');
    const rows = downloadRows(tree, pick!.choices, new Set(['Art']), new Map());
    expect(rows.every((row) => row.check === true)).toBe(true);
  });

  it('becomes Clear once anything is ticked, which unticks everything', () => {
    const choices = toggled('Art/ship.fbx', tree, new Map());
    const pick = bulkPick(tree, choices);
    expect(pick?.label).toBe('Clear');
    expect(pickedPaths(tree, pick!.choices)).toEqual([]);
  });

  it('is Clear with everything ticked', () => {
    expect(bulkPick(tree, new Map([['', true]]))?.label).toBe('Clear');
  });

  it('is not offered until the root is read', () => {
    expect(bulkPick(pickTreeOf(new Map()), new Map())).toBeNull();
  });
});

describe('picksFor', () => {
  const kept: FolderPicks = { repository: 'game@local', query: 'ship', expanded: new Set(['Art']), selected: 'Art/ship.fbx', choices: new Map([['Art', true]]) };

  it('keeps what was picked when the user comes back to the same repository', () => {
    expect(picksFor(kept, 'game@local')).toBe(kept);
  });

  it('starts afresh, every folder closed, nothing ticked and no search, for another repository or the first time', () => {
    const fresh = { repository: 'tools@local', query: '', expanded: new Set(), selected: '', choices: new Map() };
    expect(picksFor(kept, 'tools@local')).toEqual(fresh);
    expect(picksFor(undefined, 'tools@local')).toEqual(fresh);
  });
});

describe('canCreatePicked', () => {
  const formInput: NewWorkspaceFormInput = {
    server: 'local',
    repositoryName: 'game',
    repositories: [{ name: 'game', spec: 'game@local' }],
    repositoriesFailed: false,
    created: undefined,
    typedName: undefined,
    initialPath: undefined,
    workspaceNames: [],
    chosenPath: 'game',
    root: undefined,
    dynamicAvailable: false,
    kindChosen: 'partial',
    creating: false,
  };
  const form = (paths: string[], creating = false) =>
    newWorkspaceStep(newWorkspaceFormOf({ ...formInput, creating }), paths);

  it('needs something picked, and runs once', () => {
    expect(canCreatePicked(form([]), false)).toBe(false);
    expect(canCreatePicked(form(['Code']), false)).toBe(true);
    expect(canCreatePicked(form(['Code'], true), false)).toBe(false);
  });

  it('waits while a result ticked in the search waits for its folders to be read', () => {
    expect(canCreatePicked(form(['Code']), true)).toBe(false);
  });

  it('never runs a step that goes on to the folders', () => {
    expect(canCreatePicked({ kind: 'pickFolders' }, false)).toBe(false);
  });
});

describe('pickSummary', () => {
  it('counts what downloads', () => {
    expect(pickSummary([])).toBe('Nothing picked yet');
    expect(pickSummary(['Code'])).toBe('1 item to download');
    expect(pickSummary(['Code', 'Art'])).toBe('2 items to download');
  });
});

describe('pickPageDescription', () => {
  it('names the repository', () => {
    expect(pickPageDescription(' game ')).toBe('Pick the folders and files to download from game. You can change them anytime.');
  });
});

describe('pickPageHeight', () => {
  it("takes the first page's height, so the dialog keeps its size", () => {
    expect(pickPageHeight(452)).toBe(452);
  });

  it('never goes below the least that leaves folders room to open', () => {
    expect(pickPageHeight(200)).toBe(MIN_PICK_PAGE_HEIGHT);
    expect(pickPageHeight(undefined)).toBe(MIN_PICK_PAGE_HEIGHT);
  });
});
