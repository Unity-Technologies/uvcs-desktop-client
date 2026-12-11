import '../../testing/fakeWindow';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const opened = vi.hoisted(() => [] as unknown[][]);
vi.mock('../partialWorkspace/ChooseDownloadsDialog', () => ({ openChooseDownloads: (...args: unknown[]) => opened.push(args) }));
const restoring = vi.hoisted(() => [] as unknown[][]);
vi.mock('../deletedItems/RestoreDeletedDialog', () => ({ openRestoreDeleted: (...args: unknown[]) => restoring.push(args) }));

import type { TreeItem } from '@shared/domain/explorer';
import type { WorkspaceInfo } from '@shared/domain/workspace';
import type { Action, MenuEntry } from '../../lib/actions';
import { queryKeys } from '../../api/queryKeys';
import { queryClient } from '../../app/queryClient';
import { detailsHidden, useDetailsPaneStore } from '../../components/detailsPaneStore';
import { fileMenu } from './fileMenu';
import { FILES_DETAILS_KEY, useFilesViewStore } from './filesViewStore';
import { PendingChangesIndex } from './itemStatus';

const ws = '/ws';
const standard = {
  name: 'game',
  path: ws,
  repository: 'game@local',
  repositoryName: 'game',
  server: 'local',
  selector: { kind: 'branch', name: '/main' },
  loadedChangeset: 6,
  kind: 'standard',
} as WorkspaceInfo;

const item = (path: string, itemType: 'file' | 'directory' = 'file', repository = 'game@local'): TreeItem =>
  ({ path, name: path, itemType, isPrivate: false, isCheckedOut: false, repository, size: 0, date: '', changeset: 1, branch: '/main', owner: '', revisionId: 1, parentRevisionId: 0, itemId: 1 }) as TreeItem;

const chooseDownloadsIn = (menu: MenuEntry[]) =>
  menu.find((candidate): candidate is Action => typeof candidate === 'object' && 'id' in candidate && candidate.id === 'chooseDownloads');

const entryIn = (menu: MenuEntry[], id: string) =>
  menu.find((candidate): candidate is Action => typeof candidate === 'object' && 'id' in candidate && candidate.id === id);

const menuOf = (items: TreeItem[], pending = new PendingChangesIndex([])) => fileMenu(ws, items, pending);

const seed = (workspace: Partial<WorkspaceInfo>) => queryClient.setQueryData(queryKeys.inWorkspace(ws, 'info'), { ...standard, ...workspace });

describe('fileMenu: Choose what to download', () => {
  beforeEach(() => {
    opened.splice(0);
    seed({ kind: 'partial' });
  });

  it('opens the dialog on a file of a partial workspace', () => {
    const entry = chooseDownloadsIn(menuOf([item('src/main.c')]));
    expect(entry).toBeDefined();
    entry!.run();
    expect(opened).toEqual([[ws, 'src/main.c']]);
  });

  it('opens the dialog on a folder of a partial workspace', () => {
    const entry = chooseDownloadsIn(menuOf([item('src', 'directory')]));
    entry!.run();
    expect(opened).toEqual([[ws, 'src']]);
  });

  it('is offered for one item only', () => {
    expect(chooseDownloadsIn(menuOf([item('a.c'), item('b.c')]))).toBeUndefined();
  });

  it('is not offered on a private item', () => {
    expect(chooseDownloadsIn(menuOf([{ ...item('notes.txt'), isPrivate: true, repository: '' }]))).toBeUndefined();
  });

  it('is not offered on an added item', () => {
    const pending = new PendingChangesIndex([{ path: 'new.c', kinds: ['added'], itemType: 'file', size: 0, lastModified: '' }]);
    expect(chooseDownloadsIn(menuOf([item('new.c')], pending))).toBeUndefined();
  });

  it('opens the dialog on an xlink', () => {
    const xlink = { ...item('lib', 'directory', 'thirdparty@local'), xlink: { writable: true, path: '/', changeset: 4, repository: 'thirdparty', server: 'local' } };
    chooseDownloadsIn(menuOf([xlink]))!.run();
    expect(opened).toEqual([[ws, 'lib']]);
  });

  it("opens the dialog on an xlinked repository's item, which it opens the xlink to", () => {
    const entry = chooseDownloadsIn(menuOf([item('lib/x.c', 'file', 'thirdparty@local')]));
    entry!.run();
    expect(opened).toEqual([[ws, 'lib/x.c']]);
  });

  it.each([
    ['a standard workspace, where it would make it partial: that stays in its menu and the palette', { kind: 'standard' }],
    ['a dynamic workspace', { kind: 'dynamic' }],
    ['a workspace of unknown kind', { kind: undefined }],
  ] as [string, Partial<WorkspaceInfo>][])('is not offered on %s', (_, workspace) => {
    seed(workspace);
    expect(chooseDownloadsIn(menuOf([item('src/main.c')]))).toBeUndefined();
  });
});

describe('fileMenu: xlinks in a partial workspace', () => {
  const xlink = { writable: true, path: '/', changeset: 12, repository: 'lib', server: 'local' };

  it('offers no New xlink…, which it couldn’t check in; a standard workspace does', () => {
    seed({ kind: 'partial' });
    expect(entryIn(menuOf([item('src', 'directory')]), 'newXlink')).toBeUndefined();
    seed({ kind: 'standard' });
    expect(entryIn(menuOf([item('src', 'directory')]), 'newXlink')).toBeDefined();
  });

  it('keeps Edit xlink… on an xlink', () => {
    seed({ kind: 'partial' });
    expect(entryIn(menuOf([{ ...item('lib', 'directory'), xlink }]), 'editXlink')).toBeDefined();
  });
});

// With the details panel hidden, Annotate and Show changes used to change a panel no one saw, and seemed to do nothing.
describe('fileMenu: showing the file beside the tree', () => {
  const filesDetailsHidden = () => detailsHidden(useDetailsPaneStore.getState(), FILES_DETAILS_KEY);

  beforeEach(() => {
    seed({});
    useFilesViewStore.setState({ fileView: 'diff', revealRequest: null });
    useDetailsPaneStore.setState({ hidden: { [FILES_DETAILS_KEY]: true }, startedHidden: {} });
  });

  it('opens the hidden details panel on the file annotated, and selects the file', () => {
    entryIn(menuOf([item('src/main.c')]), 'annotate')!.run();

    expect(useFilesViewStore.getState().fileView).toBe('annotate');
    expect(useFilesViewStore.getState().revealRequest?.path).toBe('src/main.c');
    expect(filesDetailsHidden()).toBe(false);
  });

  it("opens the hidden details panel on the file's changes, and selects the file", () => {
    useFilesViewStore.setState({ fileView: 'annotate' });

    entryIn(menuOf([item('src/main.c')]), 'changes')!.run();

    expect(useFilesViewStore.getState().fileView).toBe('diff');
    expect(useFilesViewStore.getState().revealRequest?.path).toBe('src/main.c');
    expect(filesDetailsHidden()).toBe(false);
  });
});

describe('fileMenu: Delete', () => {
  it('names one item alone, and counts several', () => {
    expect(entryIn(menuOf([item('src/main.c')]), 'delete')?.label).toBe('Delete…');
    expect(entryIn(menuOf([item('src/main.c'), item('src/util.c'), item('lib', 'directory')]), 'delete')?.label).toBe('Delete 3 items…');
  });
});

describe('fileMenu: Restore deleted files', () => {
  beforeEach(() => {
    restoring.splice(0);
    seed({});
  });

  it('finds what was deleted under a folder, from that folder', () => {
    entryIn(menuOf([item('src', 'directory')]), 'restoreDeleted')!.run();
    expect(restoring).toEqual([[ws, 'src']]);
  });

  it('is offered on one folder alone, never on a file or several items', () => {
    expect(entryIn(menuOf([item('src/main.c')]), 'restoreDeleted')).toBeUndefined();
    expect(entryIn(menuOf([item('src', 'directory'), item('lib', 'directory')]), 'restoreDeleted')).toBeUndefined();
  });

  it('comes right after Delete, last', () => {
    const ids = menuOf([item('src', 'directory')]).flatMap((entry) => (typeof entry === 'object' && 'id' in entry ? [entry.id] : []));
    expect(ids.slice(-2)).toEqual(['delete', 'restoreDeleted']);
  });
});
