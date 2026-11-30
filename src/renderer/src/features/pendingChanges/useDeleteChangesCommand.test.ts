import { fakeApi } from '../../testing/fakeWindow';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../ui/dialog/confirm', () => import('../../testing/fakeDialogs'));

import type { ChangeKind, PendingChange } from '@shared/domain/pendingChanges';
import { hotkey } from '../../lib/shortcutRegistry';
import { deleteChangesCommand } from './useDeleteChangesCommand';

const change = (path: string, kinds: ChangeKind[]): PendingChange => ({ path, kinds, itemType: 'file', size: 0, lastModified: '' });

describe('deleteChangesCommand', () => {
  it('takes the key Files deletes with', () => {
    expect(deleteChangesCommand('/ws', [change('src/New.cs', ['added'])]).shortcut).toBe(hotkey('deleteFile'));
  });

  it('is disabled, so the key does nothing, with nothing to delete selected', () => {
    expect(deleteChangesCommand('/ws', []).disabled).toBe(true);
    expect(deleteChangesCommand('/ws', [change('src/Map.cs', ['locallyMoved']), change('src/Old.cs', ['deleted'])]).disabled).toBe(true);
  });

  it('deletes the files selected, sending private ones to the trash', async () => {
    fakeApi.answer('system.moveToTrash', () => undefined);
    const removed = new Promise<unknown[]>((resolve) => fakeApi.answer('pendingChanges.remove', (...args: unknown[]) => resolve(args)));
    const command = deleteChangesCommand('/ws', [change('src/New.cs', ['added']), change('src/Map.cs', ['changed']), change('Draft.cs', ['private'])]);
    expect(command.disabled).toBe(false);
    command.run();
    expect(await removed).toEqual(['/ws', ['src/New.cs', 'src/Map.cs']]);
    expect(fakeApi.argsOf('system.moveToTrash')).toEqual([[['/ws/Draft.cs']]]);
  });
});
