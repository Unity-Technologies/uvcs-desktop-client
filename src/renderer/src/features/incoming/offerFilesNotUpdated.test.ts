import { fakeApi } from '../../testing/fakeWindow';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('./FilesNotUpdatedDialog', () => ({ askAboutFilesNotUpdated: vi.fn() }));

import type { FileNotUpdated } from '@shared/domain/filesNotUpdated';
import { shownToasts, whereTheWindowIs } from '../../testing/operationOutcome';
import { askAboutFilesNotUpdated } from './FilesNotUpdatedDialog';
import { offerFilesNotUpdated } from './updateOperations';

const ws = '/ws';
const held: FileNotUpdated = { path: 'Art/Ship.png', reason: 'inUse', message: 'The process cannot access the file because it is being used by another process.' };
const changedHere: FileNotUpdated = { path: 'Code/Ship.cs', reason: 'changedHere', message: 'You changed this file here.' };
const denied: FileNotUpdated = { path: 'Docs/README.md', reason: 'other', message: 'Access to the path is denied.' };

afterEach(() => vi.mocked(askAboutFilesNotUpdated).mockReset());

describe('offerFilesNotUpdated', () => {
  it('shows nothing when every file was written', async () => {
    await offerFilesNotUpdated(ws, []);
    await offerFilesNotUpdated(ws, undefined);

    expect(askAboutFilesNotUpdated).not.toHaveBeenCalled();
  });

  it('does nothing more when the user closes the dialog', async () => {
    vi.mocked(askAboutFilesNotUpdated).mockResolvedValueOnce(undefined);

    await offerFilesNotUpdated(ws, [held]);

    expect(fakeApi.methods()).toEqual([]);
  });

  it('opens Incoming for files changed here', async () => {
    vi.mocked(askAboutFilesNotUpdated).mockResolvedValueOnce({ action: 'incoming' });

    await offerFilesNotUpdated(ws, [changedHere]);

    expect(whereTheWindowIs().view).toBe('incoming');
    expect(fakeApi.methods()).toEqual([]);
  });

  it('tries again with one update, and lists what is still held without saying the workspace is up to date', async () => {
    vi.mocked(askAboutFilesNotUpdated).mockResolvedValueOnce({ action: 'retry', files: [held] }).mockResolvedValueOnce(undefined);
    fakeApi.answer('workspaces.update', () => ({ notUpdated: [held] }));

    await offerFilesNotUpdated(ws, [held]);

    expect(fakeApi.argsOf('workspaces.update')).toEqual([[ws, expect.any(String), undefined]]);
    expect(askAboutFilesNotUpdated).toHaveBeenLastCalledWith([held]);
    expect(shownToasts().filter((toast) => toast.kind === 'success')).toEqual([]);
  });

  it('says the workspace is up to date once trying again wrote them all', async () => {
    vi.mocked(askAboutFilesNotUpdated).mockResolvedValueOnce({ action: 'retry', files: [held] });
    fakeApi.answer('workspaces.update', () => ({ notUpdated: [] }));

    await offerFilesNotUpdated(ws, [held]);

    expect(askAboutFilesNotUpdated).toHaveBeenCalledTimes(1);
    expect(shownToasts()).toContainEqual(expect.objectContaining({ kind: 'success', title: 'Workspace is up to date' }));
  });

  it('tries again with just those files after an update of picked items, leaving the files changed here', async () => {
    vi.mocked(askAboutFilesNotUpdated).mockResolvedValueOnce({ action: 'retry', files: [held, changedHere] }).mockResolvedValueOnce(undefined);
    fakeApi.answer('workspaces.update', () => ({ notUpdated: [] }));

    await offerFilesNotUpdated(ws, [held, changedHere], true);

    expect(fakeApi.argsOf('workspaces.update')).toEqual([[ws, expect.any(String), ['Art/Ship.png']]]);
  });

  it('tries again with just the checked files, and lists the unchecked ones again without saying the workspace is up to date', async () => {
    vi.mocked(askAboutFilesNotUpdated).mockResolvedValueOnce({ action: 'retry', files: [denied] }).mockResolvedValueOnce(undefined);
    fakeApi.answer('workspaces.update', () => ({ notUpdated: [] }));

    await offerFilesNotUpdated(ws, [held, denied]);

    expect(fakeApi.argsOf('workspaces.update')).toEqual([[ws, expect.any(String), ['Docs/README.md']]]);
    expect(askAboutFilesNotUpdated).toHaveBeenLastCalledWith([held]);
    expect(shownToasts().filter((toast) => toast.kind === 'success')).toEqual([]);
  });

  it('lists the files changed here again after trying the others again', async () => {
    vi.mocked(askAboutFilesNotUpdated).mockResolvedValueOnce({ action: 'retry', files: [held, changedHere] }).mockResolvedValueOnce(undefined);
    fakeApi.answer('workspaces.update', () => ({ notUpdated: [] }));

    await offerFilesNotUpdated(ws, [held, changedHere]);

    expect(askAboutFilesNotUpdated).toHaveBeenLastCalledWith([changedHere]);
  });

  it('discards the changes made here to the checked files, then updates the checked files', async () => {
    vi.mocked(askAboutFilesNotUpdated).mockResolvedValueOnce({ action: 'discard', files: [held, changedHere] });
    fakeApi.answer('pendingChanges.undo', () => undefined);
    fakeApi.answer('workspaces.update', () => ({ notUpdated: [] }));

    await offerFilesNotUpdated(ws, [held, changedHere]);

    expect(fakeApi.argsOf('pendingChanges.undo')).toEqual([[ws, ['Code/Ship.cs']]]);
    expect(fakeApi.argsOf('workspaces.update')).toEqual([[ws, expect.any(String), ['Art/Ship.png', 'Code/Ship.cs']]]);
    expect(fakeApi.methods()).toEqual(['pendingChanges.undo', 'workspaces.update']);
  });
});
