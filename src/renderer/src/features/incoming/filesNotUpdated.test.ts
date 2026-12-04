import { describe, expect, it } from 'vitest';
import type { FileNotUpdated } from '@shared/domain/filesNotUpdated';
import { checkedFilesOf, notUpdatedViewOf, pathAfter } from './filesNotUpdated';

const inUse = (path: string): FileNotUpdated => ({ path, reason: 'inUse', message: 'The process cannot access the file because it is being used by another process.' });
const changedHere = (path: string): FileNotUpdated => ({ path, reason: 'changedHere', message: 'You changed this file here.' });
const denied = (path: string): FileNotUpdated => ({ path, reason: 'other', message: 'Access to the path is denied.' });
const allOf = (files: readonly FileNotUpdated[]): Set<string> => new Set(files.map((file) => file.path));

describe('notUpdatedViewOf', () => {
  it('asks to close the program holding the files, then try again', () => {
    const files = [inUse('Art/Ship.png')];

    expect(notUpdatedViewOf(files, allOf(files))).toEqual({
      title: '1 file wasn’t updated',
      intro: 'Another program has it open. Close it, then try again.',
      rows: [{ path: 'Art/Ship.png', tag: 'In use', tip: 'Another program has it open.', checked: true, selected: true }],
      detail: {
        path: 'Art/Ship.png',
        happened: 'The process cannot access the file because it is being used by another process.',
        next: 'Close the program that has it open, then try again.',
      },
      allChecked: true,
      retry: 'enabled',
      discard: 'hidden',
      offersIncoming: false,
      primary: 'retry',
    });
  });

  it('leads files changed here to Incoming or to discarding the changes, where trying again would skip them again', () => {
    const files = [changedHere('Code/Ship.cs'), changedHere('Code/Hull.cs')];
    const view = notUpdatedViewOf(files, allOf(files));

    expect(view.title).toBe('2 files weren’t updated');
    expect(view.intro).toBe('You changed them here, so they keep your version. Merge the new one in Incoming, or discard your changes to take it.');
    expect(view).toMatchObject({ retry: 'hidden', discard: 'enabled', offersIncoming: true, primary: 'incoming' });
  });

  it('offers every way out for files held and files changed here, and shows cm’s words for anything else', () => {
    const files = [inUse('Art/Ship.png'), changedHere('Code/Ship.cs'), denied('Docs/README.md')];
    const view = notUpdatedViewOf(files, allOf(files));

    expect(view.intro).toBe('They keep their old version. Fix what the list says, then try again.');
    expect(view.rows.map((row) => [row.tag, row.tip])).toEqual([
      ['In use', 'Another program has it open.'],
      ['Changed here', 'You changed it here. Incoming merges it with the new version.'],
      ['Not written', 'Access to the path is denied.'],
    ]);
    expect(view).toMatchObject({ retry: 'enabled', discard: 'enabled', offersIncoming: true, primary: 'retry' });
  });

  it('enables each way out only while a checked file needs it', () => {
    const files = [inUse('Art/Ship.png'), changedHere('Code/Ship.cs')];

    expect(notUpdatedViewOf(files, new Set(['Art/Ship.png']))).toMatchObject({ allChecked: 'mixed', retry: 'enabled', discard: 'disabled' });
    expect(notUpdatedViewOf(files, new Set(['Code/Ship.cs']))).toMatchObject({ allChecked: 'mixed', retry: 'disabled', discard: 'enabled' });
    expect(notUpdatedViewOf(files, new Set())).toMatchObject({ allChecked: false, retry: 'disabled', discard: 'disabled' });
    expect(notUpdatedViewOf(files, new Set(['Code/Ship.cs'])).rows.map((row) => row.checked)).toEqual([false, true]);
  });
});

describe('the selected file', () => {
  const files = [inUse('Art/Ship.png'), changedHere('Code/Ship.cs'), denied('Docs/README.md')];

  it('details the first file until another is selected', () => {
    expect(notUpdatedViewOf(files, allOf(files)).detail?.path).toBe('Art/Ship.png');
    const view = notUpdatedViewOf(files, allOf(files), 'Code/Ship.cs');
    expect(view.rows.map((row) => row.selected)).toEqual([false, true, false]);
  });

  it('says what happened to each file in cm’s words, and what to do about it', () => {
    expect(notUpdatedViewOf(files, allOf(files), 'Code/Ship.cs').detail).toEqual({
      path: 'Code/Ship.cs',
      happened: 'You changed this file here.',
      next: 'Merge the new version in Incoming, or discard your changes to take it.',
    });
    expect(notUpdatedViewOf(files, allOf(files), 'Docs/README.md').detail).toEqual({
      path: 'Docs/README.md',
      happened: 'Access to the path is denied.',
      next: 'Fix this, then try again.',
    });
  });

  it('details the first file when the selected one is no longer listed, and none when no file is', () => {
    expect(notUpdatedViewOf(files, allOf(files), 'Gone.cs').detail?.path).toBe('Art/Ship.png');
    expect(notUpdatedViewOf([], new Set()).detail).toBeNull();
  });

  it('moves the selection up and down the list, and stops at its ends', () => {
    expect(pathAfter(files, 'Art/Ship.png', 1)).toBe('Code/Ship.cs');
    expect(pathAfter(files, 'Code/Ship.cs', -1)).toBe('Art/Ship.png');
    expect(pathAfter(files, 'Docs/README.md', 1)).toBe('Docs/README.md');
    expect(pathAfter(files, 'Art/Ship.png', -1)).toBe('Art/Ship.png');
  });
});

describe('checkedFilesOf', () => {
  it('keeps the checked files in the list’s order', () => {
    const files = [inUse('Art/Ship.png'), changedHere('Code/Ship.cs'), denied('Docs/README.md')];

    expect(checkedFilesOf(files, new Set(['Docs/README.md', 'Art/Ship.png']))).toEqual([files[0], files[2]]);
  });
});
