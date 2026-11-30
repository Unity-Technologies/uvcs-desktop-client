import { describe, expect, it } from 'vitest';
import type { FileNotUpdated } from '@shared/domain/filesNotUpdated';
import { notUpdatedViewOf } from './filesNotUpdated';

const inUse = (path: string): FileNotUpdated => ({ path, reason: 'inUse', message: 'The process cannot access the file because it is being used by another process.' });
const changedHere = (path: string): FileNotUpdated => ({ path, reason: 'changedHere', message: 'You changed this file here.' });
const denied = (path: string): FileNotUpdated => ({ path, reason: 'other', message: 'Access to the path is denied.' });

describe('notUpdatedViewOf', () => {
  it('asks to close the program holding the files, then try again', () => {
    const view = notUpdatedViewOf([inUse('Art/Ship.png')]);

    expect(view).toEqual({
      title: '1 file wasn’t updated',
      intro: 'Another program has it open. Close it, then try again.',
      rows: [{ path: 'Art/Ship.png', tag: 'In use', tip: 'Another program has it open.' }],
      canRetry: true,
      offersIncoming: false,
      primary: 'retry',
    });
  });

  it('leads files changed here to Incoming, where trying again would skip them again', () => {
    const view = notUpdatedViewOf([changedHere('Code/Ship.cs'), changedHere('Code/Hull.cs')]);

    expect(view.title).toBe('2 files weren’t updated');
    expect(view.intro).toBe('You changed them here, so they keep your version. Merge the new one in Incoming.');
    expect(view).toMatchObject({ canRetry: false, offersIncoming: true, primary: 'incoming' });
  });

  it('offers both ways out for files held and files changed here, and shows cm’s words for anything else', () => {
    const view = notUpdatedViewOf([inUse('Art/Ship.png'), changedHere('Code/Ship.cs'), denied('Docs/README.md')]);

    expect(view.intro).toBe('They keep their old version. Fix what the list says, then try again.');
    expect(view.rows.map((row) => [row.tag, row.tip])).toEqual([
      ['In use', 'Another program has it open.'],
      ['Changed here', 'You changed it here. Incoming merges it with the new version.'],
      ['Not written', 'Access to the path is denied.'],
    ]);
    expect(view).toMatchObject({ canRetry: true, offersIncoming: true, primary: 'retry' });
  });
});
