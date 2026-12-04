import { describe, expect, it } from 'vitest';
import { filteredNow } from '../../../testing/filteredNow';
import { branchChoiceTexts, branchChooser, setBranchesChosen } from './branchChoice';

const all = ['/main', '/main/a', '/main/b'];

describe("the Branches filter's search", () => {
  const branches = ['/main', '/main/task-12', '/main/Fix-Crash'];
  const found = (query: string) => filteredNow(branches, branchChoiceTexts, { query });

  it('finds branches by every word of their name, in any case', () => {
    expect(found('fix CRASH')).toEqual(['/main/Fix-Crash']);
    expect(found('main task')).toEqual(['/main/task-12']);
  });

  it('keeps the very list while nothing is searched', () => {
    expect(found(' ')).toBe(branches);
  });
});

describe('branch choice', () => {
  it('starts with every branch chosen, including ones not loaded yet', () => {
    expect(branchChooser(null)('/main/new')).toBe(true);
  });

  it('tells the chosen branches from the rest', () => {
    const isChosen = branchChooser(['/main', '/main/b']);
    expect(all.filter(isChosen)).toEqual(['/main', '/main/b']);
  });

  it('unchecking one keeps the others', () => {
    expect(setBranchesChosen(null, all, ['/main/a'], false)).toEqual(['/main', '/main/b']);
  });

  it('checking the last unchecked one shows every branch again', () => {
    expect(setBranchesChosen(['/main', '/main/b'], all, ['/main/a'], true)).toBeNull();
  });

  it('can uncheck everything', () => {
    expect(setBranchesChosen(null, all, all, false)).toEqual([]);
  });
});
