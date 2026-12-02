import { fakeApi } from '../../testing/fakeWindow';
import { afterEach, describe, expect, it } from 'vitest';
import type { IncomingSummary } from '@shared/domain/incoming';
import type { WorkspaceInfo } from '@shared/domain/workspace';
import { queryKeys } from '../../api/queryKeys';
import { recheckIncoming } from '../../features/incoming/useIncomingSummary';
import { shownToasts } from '../../testing/operationOutcome';
import { useRunningOperationsStore } from '../operations/runningOperationsStore';
import { queryClient } from '../queryClient';
import { updateUnlessUpToDate } from './workspaceOperations';

// `updateUnlessUpToDate` with the real incoming check (`recheckIncoming`), which workspaceOperations.test.ts mocks.
const ws = '/ws';

function workspaceAt(loadedChangeset: number): void {
  const info: WorkspaceInfo = { name: 'game', path: ws, repository: 'game@local', repositoryName: 'game', server: 'local', selector: { kind: 'branch', name: '/main' }, loadedChangeset, kind: 'standard' };
  queryClient.setQueryData(queryKeys.inWorkspace(ws, 'info'), info);
}

/** What the server answers the incoming check, in turn: a summary, or a failure. */
function checksAnswer(...answers: (IncomingSummary | Error)[]): void {
  fakeApi.answer('merge.incomingSummary', () => {
    const answer = answers.shift();
    if (answer instanceof Error) throw answer;
    return answer;
  });
}

afterEach(() => useRunningOperationsStore.setState({ operations: [], rewritesEndedAt: {} }));

describe('updateUnlessUpToDate with the real incoming check', () => {
  it('updates anyway when the check fails, whatever an earlier check said: never "Already up to date" on a stale answer', async () => {
    workspaceAt(10);
    checksAnswer({ branch: '/main', loadedChangeset: 10, headChangeset: 10, changesetCount: 0, countCapped: false, authors: [] }, new Error('offline'));
    await recheckIncoming(ws);
    fakeApi.answer('workspaces.update', () => ({ notUpdated: [] }));

    await updateUnlessUpToDate(ws);

    expect(fakeApi.methods()).toContain('workspaces.update');
    expect(shownToasts().map((toast) => toast.title)).not.toContain('Already up to date');
  });

  it('brings the whole branch while the check waits for the info after an update, from what it last saw', async () => {
    const nothingDownloaded: IncomingSummary = { branch: '/main', nothingDownloaded: true, headChangeset: 432654 };
    workspaceAt(0);
    checksAnswer(nothingDownloaded);
    await recheckIncoming(ws);
    // An update ended after the info was read: until it's read again, it still says changeset 0.
    useRunningOperationsStore.setState({ rewritesEndedAt: { [ws]: Date.now() + 60_000 } });
    fakeApi.answer('workspaces.update', () => ({ notUpdated: [] }));

    await updateUnlessUpToDate(ws);

    expect(fakeApi.argsOf('merge.incomingSummary')).toHaveLength(1);
    expect(shownToasts()).toEqual([{ kind: 'success', title: 'Updated to cs:432654' }]);
  });
});
