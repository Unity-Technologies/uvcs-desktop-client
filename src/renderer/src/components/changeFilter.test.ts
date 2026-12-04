import { describe, expect, it } from 'vitest';
import { filteredNow } from '../testing/filteredNow';
import { changeChipsFilter, changeFilterPlaceholder, changeTextsOf, countTones, offeredTones, ownTone, statusTones, toneRank, type ChangeChips } from './changeFilter';
import type { StatusTone } from './StatusBadge';

interface Change {
  path: string;
  statuses: readonly StatusTone[];
  flagged: boolean;
}

const textsOf = changeTextsOf((change: Change) => change.path);
const shownBy = (changes: readonly Change[], { query, ...chips }: ChangeChips & { query: string }) =>
  filteredNow(changes, textsOf, {
    query,
    alsoMatches: changeChipsFilter(
      chips,
      (change: Change) => change.statuses,
      (change) => change.flagged,
    ),
  });

/** Whether the change shows for the filter's words and chips. */
function matchesChangeFilter(path: string, statuses: readonly StatusTone[], filter: ChangeChips & { query: string }, flagged = false): boolean {
  return shownBy([{ path, statuses, flagged }], filter).length === 1;
}

describe('offeredTones', () => {
  it('always offers the common statuses and adds the others only when present', () => {
    expect(offeredTones(new Set())).toEqual(['changed', 'moved', 'deleted', 'added']);
    expect(offeredTones(new Set(['muted', 'private', 'permissions']))).toEqual(['changed', 'moved', 'deleted', 'added', 'permissions', 'private', 'muted']);
  });
});

describe("a list of changes' filter", () => {
  it('matches everything when nothing is set', () => {
    expect(matchesChangeFilter('src/a.ts', ['added'], { query: '', tones: new Set() })).toBe(true);
  });

  it('matches the path ignoring case and surrounding spaces', () => {
    expect(matchesChangeFilter('src/App.ts', ['added'], { query: ' app ', tones: new Set() })).toBe(true);
    expect(matchesChangeFilter('src/App.ts', ['added'], { query: 'lib', tones: new Set() })).toBe(false);
  });

  it('takes each word on its own, as the rows highlight them', () => {
    expect(matchesChangeFilter('src/ui/LoginButton.tsx', ['added'], { query: 'button src', tones: new Set() })).toBe(true);
    expect(matchesChangeFilter('src/ui/LoginButton.tsx', ['added'], { query: 'button lib', tones: new Set() })).toBe(false);
  });

  it('keeps only the chosen statuses', () => {
    const filter = { query: '', tones: new Set(['added', 'deleted'] as const) };
    expect(matchesChangeFilter('a', ['deleted'], filter)).toBe(true);
    expect(matchesChangeFilter('a', ['changed'], filter)).toBe(false);
  });

  it('finds a moved file that changed by its C and by its M', () => {
    const movedAndChanged = statusTones('moved', true);
    expect(matchesChangeFilter('a', movedAndChanged, { query: '', tones: new Set(['changed'] as const) })).toBe(true);
    expect(matchesChangeFilter('a', movedAndChanged, { query: '', tones: new Set(['moved'] as const) })).toBe(true);
    expect(matchesChangeFilter('a', movedAndChanged, { query: '', tones: new Set(['added'] as const) })).toBe(false);
    expect(matchesChangeFilter('a', statusTones('moved', false), { query: '', tones: new Set(['changed'] as const) })).toBe(false);
  });
});

describe("a list of changes' filter with a flag", () => {
  it('keeps only the flagged changes while asked, with the rest of the filter', () => {
    const onlyFlagged = { query: '', tones: new Set<never>(), onlyFlagged: true };
    expect(matchesChangeFilter('src/a.ts', ['added'], onlyFlagged, true)).toBe(true);
    expect(matchesChangeFilter('src/a.ts', ['added'], onlyFlagged, false)).toBe(false);
    expect(matchesChangeFilter('src/a.ts', ['added'], { ...onlyFlagged, query: 'lib' }, true)).toBe(false);
    expect(matchesChangeFilter('src/a.ts', ['added'], { ...onlyFlagged, tones: new Set(['deleted'] as const) }, true)).toBe(false);
  });

  it('ignores the flag otherwise', () => {
    expect(matchesChangeFilter('src/a.ts', ['added'], { query: '', tones: new Set() }, false)).toBe(true);
  });
});

describe('nothing to filter by', () => {
  const changes: Change[] = [
    { path: 'src/a.ts', statuses: ['added'], flagged: false },
    { path: 'src/b.ts', statuses: ['changed'], flagged: true },
  ];

  it('keeps the very list with no words, no status and not only the flagged', () => {
    expect(shownBy(changes, { query: '  ', tones: new Set() })).toBe(changes);
  });

  it('filters by the words, a status or the flag alone', () => {
    expect(shownBy(changes, { query: 'a', tones: new Set() })).not.toBe(changes);
    expect(shownBy(changes, { query: '', tones: new Set(['added'] as const) })).toEqual([changes[0]]);
    expect(shownBy(changes, { query: '', tones: new Set(), onlyFlagged: true })).toEqual([changes[1]]);
  });

  it('leaves the chips out of the filter while none is on', () => {
    expect(changeChipsFilter({ tones: new Set() }, (change: Change) => change.statuses, undefined)).toBeUndefined();
  });
});

describe('statusTones', () => {
  it('is the status alone, or C before it for a change whose content changed too', () => {
    expect(statusTones('moved', false)).toEqual(['moved']);
    expect(statusTones('moved', true)).toEqual(['changed', 'moved']);
    expect(statusTones('changed', true)).toEqual(['changed']);
  });

  it('gives the same array every time, so filtering a long list allocates nothing per change', () => {
    expect(statusTones('moved', true)).toBe(statusTones('moved', true));
    expect(statusTones('added', false)).toBe(statusTones('added', false));
  });
});

describe('ownTone', () => {
  it("is a file's last status: a moved file that changed is a moved one, as its row's last letter says", () => {
    expect(ownTone(statusTones('moved', true))).toBe('moved');
    expect(ownTone(statusTones('added', false))).toBe('added');
  });
});

describe('toneRank', () => {
  it("orders the statuses as the chips are", () => {
    const chips = offeredTones(new Set(['private', 'conflict']));
    expect([...chips].sort((a, b) => toneRank(a) - toneRank(b))).toEqual(chips);
  });
});

describe('countTones', () => {
  it('counts the changes of each status', () => {
    expect(countTones([['changed'], ['private'], ['changed'], ['added']])).toEqual(new Map([['changed', 2], ['private', 1], ['added', 1]]));
  });

  it('counts a moved file that changed under both its statuses', () => {
    expect(countTones([['changed', 'moved'], ['moved'], ['changed']])).toEqual(new Map([['changed', 2], ['moved', 2]]));
  });
});

describe('changeFilterPlaceholder', () => {
  it('counts the files in the right number', () => {
    expect(changeFilterPlaceholder(1)).toBe('Filter 1 file');
    expect(changeFilterPlaceholder(0)).toBe('Filter 0 files');
    expect(changeFilterPlaceholder(1204)).toBe('Filter 1,204 files');
    expect(changeFilterPlaceholder(undefined)).toBe('Filter files');
  });
});
