import { describe, expect, it } from 'vitest';
import type { Branch } from '@shared/domain/branch';
import { filteredNow } from '../../testing/filteredNow';
import { syncBranchFilterTexts } from './syncBranchFilterTexts';

const branch = (name: string, owner: string, comment = ''): Branch => ({
  id: name.length,
  name,
  parent: '/main',
  comment,
  owner,
  date: '',
  headChangeset: 1,
  guid: '',
  repository: 'game@local',
});

describe("Sync's branch filter", () => {
  const branches = [branch('/main/login', 'ana.diaz@unity3d.com', 'Not shown in Sync'), branch('/main/shop', 'bob')];
  const names = (query: string) => filteredNow(branches, syncBranchFilterTexts, { query }).map((shown) => shown.name);

  it('looks through the branch and its creator as shown or stored, every word in any order', () => {
    expect(names('LOGIN')).toEqual(['/main/login']);
    expect(names('Ana Diaz')).toEqual(['/main/login']);
    expect(names('bob shop')).toEqual(['/main/shop']);
    expect(names('main')).toEqual(['/main/login', '/main/shop']);
  });

  it("doesn't look through the comment, which the row doesn't show", () => {
    expect(names('shown')).toEqual([]);
  });
});
