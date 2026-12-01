import { describe, expect, it } from 'vitest';
import type { FileNotUpdated } from '@shared/domain/filesNotUpdated';
import { checkedFilesOf, notUpdatedViewOf } from './filesNotUpdated';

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
      rows: [{ path: 'Art/Ship.png', tag: 'In use', tip: 'Another program has it open.', checked: true }],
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

describe('checkedFilesOf', () => {
  it('keeps the checked files in the list’s order', () => {
    const files = [inUse('Art/Ship.png'), changedHere('Code/Ship.cs'), denied('Docs/README.md')];

    expect(checkedFilesOf(files, new Set(['Docs/README.md', 'Art/Ship.png']))).toEqual([files[0], files[2]]);
  });
});
