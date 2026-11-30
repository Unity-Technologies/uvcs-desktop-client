import { describe, expect, it } from 'vitest';
import type { TreeItem } from '@shared/domain/explorer';
import { fileTreeColumnsShown, itemBranch, itemChangeset, itemCreator, itemDate, itemSize, itemStatusWords, itemTypeName } from './fileColumns';
import type { ItemStatus } from './itemStatus';

const file = {
  path: 'src/app.ts',
  name: 'app.ts',
  itemType: 'file',
  size: 15,
  date: '2026-09-01T10:00:00Z',
  isPrivate: false,
  isCheckedOut: false,
  changeset: 42,
  branch: '/main/task',
  owner: 'ana.diaz',
} as TreeItem;
const privateFile = { ...file, isPrivate: true, changeset: null, branch: '', owner: '' } as TreeItem;
const changed: ItemStatus = { tone: 'changed', label: 'Changed', onDisk: { size: 30, date: '2026-09-27T13:32:04+02:00' } };

describe('itemStatusWords', () => {
  it('says a pending change as the status letter’s tooltip does', () => {
    expect(itemStatusWords(file, changed)).toBe('Changed');
  });

  it('calls an item with no pending change Unchanged, or Private', () => {
    expect(itemStatusWords(file, null)).toBe('Unchanged');
    expect(itemStatusWords(privateFile, null)).toBe('Private');
  });
});

describe('itemTypeName', () => {
  it.each([
    [{ name: 'logo.PNG', itemType: 'binaryFile' }, 'PNG file'],
    [{ name: 'app.test.ts', itemType: 'file' }, 'TS file'],
    [{ name: '.gitignore', itemType: 'file' }, 'GITIGNORE file'],
    [{ name: 'Makefile', itemType: 'file' }, 'File'],
    [{ name: 'notes.', itemType: 'file' }, 'File'],
    [{ name: 'src', itemType: 'directory' }, 'Folder'],
    [{ name: 'latest', itemType: 'symlink' }, 'Symbolic link'],
    [{ name: 'engine', itemType: 'directory', xlink: { writable: true, path: '/', changeset: 3, repository: 'engine' } }, 'Xlink'],
  ] as const)('names %o a %s', (item, name) => {
    expect(itemTypeName(item as Pick<TreeItem, 'name' | 'itemType' | 'xlink'>)).toBe(name);
  });
});

describe('itemSize', () => {
  it('gives a changed file’s size on disk, else its revision’s', () => {
    expect(itemSize(file, changed)).toBe(30);
    expect(itemSize(file, null)).toBe(15);
  });

  it('gives folders and links no size', () => {
    expect(itemSize({ ...file, itemType: 'directory' }, null)).toBeNull();
    expect(itemSize({ ...file, itemType: 'symlink' }, null)).toBeNull();
  });
});

describe('itemDate', () => {
  it('gives a changed file’s date on disk, else its revision’s', () => {
    expect(itemDate(file, changed)).toBe('2026-09-27T13:32:04+02:00');
    expect(itemDate(file, null)).toBe('2026-09-01T10:00:00Z');
    expect(itemDate({ ...file, date: '' }, null)).toBeUndefined();
  });
});

describe('the revision columns', () => {
  it('name the changeset, branch and author of a controlled item', () => {
    expect([itemChangeset(file), itemBranch(file), itemCreator(file)]).toEqual(['42', '/main/task', 'ana.diaz']);
  });

  it('name none for a private item', () => {
    expect([itemChangeset(privateFile), itemBranch(privateFile), itemCreator(privateFile)]).toEqual([null, null, undefined]);
  });

  it('name the shelve of a shelve’s revision, which has no changeset or branch', () => {
    const shelved = { ...file, changeset: null, shelveId: 7, branch: '' } as TreeItem;
    expect([itemChangeset(shelved), itemBranch(shelved)]).toEqual(['Shelve 7', null]);
  });
});

describe('fileTreeColumnsShown', () => {
  const columns = [{ id: 'name' }, { id: 'status' }, { id: 'date' }];

  it('shows the Status column in a workspace’s tree, and none in a repository’s', () => {
    expect(fileTreeColumnsShown(columns, true).map((column) => column.id)).toEqual(['name', 'status', 'date']);
    expect(fileTreeColumnsShown(columns, false).map((column) => column.id)).toEqual(['name', 'date']);
  });
});
