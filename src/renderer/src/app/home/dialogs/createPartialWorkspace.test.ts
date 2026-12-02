import { commandFailure, fakeApi } from '../../../testing/fakeWindow';
import { describe, expect, it, vi } from 'vitest';
import type { CreatePartialWorkspaceRequest } from '@shared/api/workspaces';
import { queryKeys } from '../../../api/queryKeys';
import { shownToasts, watchRefreshes } from '../../../testing/operationOutcome';
import { queryClient } from '../../queryClient';
import { createPartialWorkspace } from './createPartialWorkspace';

const request: CreatePartialWorkspaceRequest = { name: 'game', path: '/Users/me/wkspaces/game', repository: 'game@local', downloads: ['Code', 'Audio/engine.wav'] };
const created = { name: 'game', path: request.path, guid: 'g' };

describe('createPartialWorkspace', () => {
  it('creates the workspace with the picks as one operation with a progress card, then opens it once they are downloaded', async () => {
    const open = vi.fn();
    const whileCreating: { opened?: boolean; card?: string } = {};
    fakeApi.answer('workspaces.createPartial', () => {
      whileCreating.opened = open.mock.calls.length > 0;
      whileCreating.card = shownToasts().find((toast) => toast.kind === 'progress')?.title;
      return created;
    });

    expect(await createPartialWorkspace(request, open)).toBe(true);

    expect(fakeApi.methods()).toEqual(['workspaces.createPartial']);
    expect(fakeApi.argsOf('workspaces.createPartial')).toEqual([[request, expect.any(String)]]);
    expect(whileCreating).toEqual({ opened: false, card: 'Creating workspace' });
    expect(open).toHaveBeenCalledWith(request.path);
    expect(shownToasts()).toEqual([{ kind: 'success', title: 'Workspace has the folders you picked' }]);
  });

  it('refreshes the workspace list, and no view: no window shows the workspace yet', async () => {
    fakeApi.answer('workspaces.createPartial', () => created);
    queryClient.setQueryData(queryKeys.workspaces, []);
    const refreshed = watchRefreshes(request.path);

    await createPartialWorkspace(request, () => {});

    expect(queryClient.getQueryState(queryKeys.workspaces)?.isInvalidated).toBe(true);
    expect(refreshed()).toEqual([]);
  });

  it('opens nothing when the download fails, and says so: main deleted the workspace', async () => {
    const open = vi.fn();
    fakeApi.answer('workspaces.createPartial', () => {
      throw commandFailure('The path /Code was not found.');
    });

    expect(await createPartialWorkspace(request, open)).toBe(false);

    expect(open).not.toHaveBeenCalled();
    expect(shownToasts()).toEqual([{ kind: 'error', title: 'Creating workspace failed', detail: 'The path /Code was not found.' }]);
  });
});
