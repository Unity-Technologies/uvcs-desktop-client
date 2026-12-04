import '../../testing/fakeWindow';
import { describe, expect, it, vi } from 'vitest';

const ran = vi.hoisted(() => [] as string[]);
vi.mock('../changesets/changesetOperations', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  openChangesetDiff: (changeset: { id: number }, focusPath?: string) => void ran.push(`diff cs:${changeset.id} ${focusPath}`),
}));

import type { DeletedItem } from '@shared/domain/deletedItem';
import type { Action, MenuEntry } from '../../lib/actions';
import { deletedItemMenu } from './deletedItemMenu';

const deletion: DeletedItem = { id: 99, itemId: 87, path: 'src/Enemy.cs', changesetId: 5, branch: '/main', owner: 'ana', date: '', repository: 'game@local' };
const entryIn = (menu: MenuEntry[], id: string) =>
  menu.find((candidate): candidate is Action => typeof candidate === 'object' && 'id' in candidate && candidate.id === id);

describe('deletedItemMenu', () => {
  it('opens the diff of the changeset that deleted the item, on the item, once the dialog closes', () => {
    ran.splice(0);
    const menu = deletedItemMenu('/ws', [deletion], () => undefined, () => ran.push('close'));
    const diff = entryIn(menu, 'changesetDiff')!;
    expect(diff.label).toBe('Open diff of changeset 5');
    diff.run();
    expect(ran).toEqual(['close', 'diff cs:5 src/Enemy.cs']);
  });

  it('offers the diff for one item alone', () => {
    expect(entryIn(deletedItemMenu('/ws', [deletion, { ...deletion, id: 100, changesetId: 6 }], () => undefined), 'changesetDiff')).toBeUndefined();
  });
});
