import '../../../testing/fakeWindow';
import type { QueryClient, QueryObserverOptions } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Branch } from '@shared/domain/branch';
import { workspacePlace } from '@shared/domain/place';
import { everyBranchQuery } from '../../commands/paletteQueries';
import { createQueryClient } from '../../queryClient';
import { fakeApi } from '../../../testing/fakeWindow';
import { readQuery, showOnce } from '../../../testing/queryProbes';
import { suggestionBranchesQuery } from './suggestionBranchesQuery';

const PLACE = workspacePlace('/work/game');
const branch = (name: string): Branch => ({ id: 1, name, parent: '/main', comment: '', owner: 'ana', date: '2026-11-30T10:00:00Z', headChangeset: 2, guid: `g-${name}`, repository: 'game@local' });

let client: QueryClient;
beforeEach(() => {
  client = createQueryClient();
  client.mount();
  fakeApi.answer('branches.list', () => [branch('/main/scm1234')]);
});
afterEach(() => {
  client.unmount();
  client.clear();
});

/** Settings showing its suggestions for a moment, as `useBranchNaming` or `useSuggestedLink` reads their branches. */
async function showSuggestions(place: typeof PLACE | null, wanted: boolean): Promise<void> {
  await showOnce(client, suggestionBranchesQuery(place, wanted) as QueryObserverOptions);
}

describe('the branches Settings suggests a rule or a tracker from (suggestionBranchesQuery)', () => {
  it('reads every branch, as the palette does, when no view has read them yet', async () => {
    await showSuggestions(PLACE, true);

    expect(fakeApi.argsOf('branches.list')).toEqual([[PLACE, {}]]);
  });

  it('asks nothing when the palette already read them: one cache entry for both', async () => {
    await readQuery(client, everyBranchQuery(PLACE).queryKey, { answer: () => [branch('/main/scm1234')] });

    await showSuggestions(PLACE, true);

    expect(fakeApi.argsOf('branches.list')).toEqual([]);
  });

  it('reads nothing while nothing is to be suggested, or with no place open', async () => {
    await showSuggestions(PLACE, false);
    await showSuggestions(null, true);

    expect(fakeApi.argsOf('branches.list')).toEqual([]);
  });
});
