import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { repositoryPlace, workspacePlace } from '@shared/domain/place';
import { FOUND_DELETED_ITEMS } from '../cm/deletedItems';
import { findQueryArgs } from '../cm/findQuery';
import { recordsOutput } from '../cm/testing/cmOutput';
import { fakeCmClient, type CmAnswer } from '../cm/testing/fakeCmClient';
import { createDeletedItemsService } from './deletedItemsService';
import { serviceContext } from './testing/serviceContext';

const WORKSPACE = join(tmpdir(), 'wkspaces', 'game');

const DOCS = { id: 98, itemid: 48, changeset: 2, branch: 'br:/main', owner: 'ana@acme.com', date: '2026-12-03T11:56:05+01:00', repname: 'game', repserver: 'local' };
const ENEMY = { ...DOCS, id: 99, itemid: 87 };

function deletedItems(answers: Record<string, CmAnswer>) {
  const fake = fakeCmClient(answers);
  return { ...fake, service: createDeletedItemsService(serviceContext(fake.cm)) };
}

describe('deleted items', () => {
  it("lists a workspace's deletions with one cm find in a process of its own, by their paths in the repository", async () => {
    const printed = recordsOutput(FOUND_DELETED_ITEMS, { ...DOCS, path: join(WORKSPACE, 'docs') }, { ...ENEMY, path: join(WORKSPACE, 'src', 'Enemy.cs') });
    const { service, commands } = deletedItems({ 'find removed': printed });

    const listed = await service.list(workspacePlace(WORKSPACE), { owners: ['me'], limit: 5001 });

    expect(commands).toMatchObject([{ via: 'execute', args: findQueryArgs(FOUND_DELETED_ITEMS, "where owner = 'me' limit 5001"), options: { cwd: WORKSPACE } }]);
    expect(listed).toEqual([
      { id: 98, itemId: 48, path: 'docs', changesetId: 2, branch: '/main', owner: 'ana@acme.com', date: '2026-12-03T11:56:05+01:00', repository: 'game@local' },
      { id: 99, itemId: 87, path: 'src/Enemy.cs', changesetId: 2, branch: '/main', owner: 'ana@acme.com', date: '2026-12-03T11:56:05+01:00', repository: 'game@local' },
    ]);
  });

  it("lists a repository's deletions outside every workspace, by their server paths", async () => {
    const serverPath = process.platform === 'win32' ? '\\src\\Enemy.cs' : '/src/Enemy.cs';
    const { service, commands } = deletedItems({ 'find removed': recordsOutput(FOUND_DELETED_ITEMS, { ...ENEMY, path: serverPath }) });

    const listed = await service.list(repositoryPlace('game@local'), {});

    expect(commands).toMatchObject([{ via: 'execute', args: findQueryArgs(FOUND_DELETED_ITEMS, '', 'game@local'), options: { outsideWorkspaces: true } }]);
    expect(listed).toMatchObject([{ id: 99, path: 'src/Enemy.cs' }]);
  });
});
