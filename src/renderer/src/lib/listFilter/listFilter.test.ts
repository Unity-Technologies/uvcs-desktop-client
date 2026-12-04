import { describe, expect, it } from 'vitest';
import { countCalls } from '@shared/testing/countCalls';
import { ListFilter, narrows, type FilterRun } from './listFilter';

interface Branch {
  name: string;
  comment: string;
  owner: string;
}

const branches: Branch[] = [
  { name: '/main/scm1042', comment: '[CLI]: cm ls: resolve owner names in one batch', owner: 'ana' },
  { name: '/main/task7', comment: 'Faster checkin of big files', owner: 'luis' },
  { name: '/main/FIX-crash', comment: '', owner: 'ana' },
  { name: '/main/Straße', comment: 'İstanbul office', owner: 'deniz' },
];
const textsOf = (branch: Branch) => [branch.name, branch.comment, branch.owner];
const never = () => false;

function finished<T>(run: FilterRun<T>): readonly T[] {
  run.step(never);
  return run.shown();
}

function names(rows: readonly Branch[]): string[] {
  return rows.map((branch) => branch.name);
}

function shownBy(query: string, alsoMatches?: (branch: Branch) => boolean): string[] {
  return names(finished(new ListFilter(branches, textsOf).start({ query, alsoMatches })));
}

describe('ListFilter', () => {
  it('finds a row by a word of any of its texts, in any case', () => {
    expect(shownBy('BATCH')).toEqual(['/main/scm1042']);
    expect(shownBy('luis')).toEqual(['/main/task7']);
    expect(shownBy('fix-CRASH')).toEqual(['/main/FIX-crash']);
  });

  it('needs every word typed, in any order, each in any of the texts', () => {
    expect(shownBy('owner resolve')).toEqual(['/main/scm1042']);
    expect(shownBy('ana main')).toEqual(['/main/scm1042', '/main/FIX-crash']);
    expect(shownBy('owner checkin')).toEqual([]);
  });

  it('finds each word in one of the texts, never across two', () => {
    expect(shownBy('scm1042cli')).toEqual([]);
    expect(shownBy('scm1042 cli')).toEqual(['/main/scm1042']);
  });

  it('finds Unicode as it is lower-cased', () => {
    expect(shownBy('straße')).toEqual(['/main/Straße']);
    expect(shownBy('i̇stanbul')).toEqual(['/main/Straße']);
  });

  it('keeps the very list when nothing filters it', () => {
    const run = new ListFilter(branches, textsOf).start({ query: '  ' });
    expect(run.done).toBe(true);
    expect(run.shown()).toBe(branches);
  });

  it("applies the list's other filters with the words, or alone", () => {
    const byAna = (branch: Branch) => branch.owner === 'ana';
    expect(shownBy('main', byAna)).toEqual(['/main/scm1042', '/main/FIX-crash']);
    expect(shownBy('', byAna)).toEqual(['/main/scm1042', '/main/FIX-crash']);
    expect(shownBy('checkin', byAna)).toEqual([]);
  });

  it('looks at the rows a slice at a time, and shows them only once it has looked at every one', () => {
    const run = new ListFilter(branches, textsOf).start({ query: 'main' });
    let asked = 0;
    expect(run.step(() => ++asked > 2)).toBe(false);
    expect(() => run.shown()).toThrow();
    expect(run.step(never)).toBe(true);
    expect(names(run.shown())).toEqual(names(branches));
  });

  it('shows the same array each time it is asked', () => {
    const run = new ListFilter(branches, textsOf).start({ query: 'main' });
    expect(finished(run)).toBe(run.shown());
  });

  it("works each row's text out once for the whole list, not on each keystroke", () => {
    const rows = Array.from({ length: 1000 }, (_, i) => ({ name: `/main/task${i}`, comment: `Fix ${i}`, owner: 'ana' }));
    const counted = { textsOf };
    const filter = new ListFilter(rows, (row: Branch) => counted.textsOf(row));
    const { calls } = countCalls(counted, 'textsOf', () => {
      for (const query of ['f', 'task', 'fix 9', 'ana']) finished(filter.start({ query }));
    });
    expect(calls).toBe(rows.length);
  });

  it('looks only at the rows the last query found when the new one adds to it', () => {
    const rows = Array.from({ length: 1000 }, (_, i) => ({ name: `/main/task${i}`, comment: i % 100 === 0 ? 'crash' : 'fix', owner: 'ana' }));
    const filter = new ListFilter(rows, textsOf);
    finished(filter.start({ query: 'crash' }));
    let looked = 0;
    const run = filter.start({ query: 'crash task1' });
    run.step(() => (looked++, false));
    expect(looked).toBe(10);
    expect(names(run.shown())).toEqual(['/main/task100']);
  });

  it('looks at every row again when the query no longer adds to the last one, or the other filters changed', () => {
    const rows = Array.from({ length: 100 }, (_, i) => ({ name: `/main/task${i}`, comment: 'fix', owner: 'ana' }));
    const filter = new ListFilter(rows, textsOf);
    const lookedBy = (query: string, alsoMatches?: (branch: Branch) => boolean) => {
      let looked = 0;
      filter.start({ query, alsoMatches }).step(() => (looked++, false));
      return looked;
    };
    finished(filter.start({ query: 'task1' }));
    expect(lookedBy('task')).toBe(100);
    finished(filter.start({ query: 'task1' }));
    expect(lookedBy('task1', () => true)).toBe(100);
  });

  it('narrows only from a run that finished', () => {
    const rows = Array.from({ length: 100 }, (_, i) => ({ name: `/main/task${i}`, comment: 'fix', owner: 'ana' }));
    const filter = new ListFilter(rows, textsOf);
    let asked = 0;
    filter.start({ query: 'task5' }).step(() => ++asked > 10);
    const run = filter.start({ query: 'task55' });
    expect(names(finished(run))).toEqual(['/main/task55']);
  });
});

describe('narrows', () => {
  it('holds when each word typed before is inside a word typed now', () => {
    expect(narrows(['fix'], ['fixed'])).toBe(true);
    expect(narrows(['fix'], ['fix', 'crash'])).toBe(true);
    expect(narrows(['crash', 'fix'], ['prefix', 'crashes'])).toBe(true);
    expect(narrows([], ['fix'])).toBe(true);
  });

  it('fails when a word typed before was taken out or changed', () => {
    expect(narrows(['fixed'], ['fix'])).toBe(false);
    expect(narrows(['fix', 'crash'], ['fix'])).toBe(false);
    expect(narrows(['fix'], ['fox'])).toBe(false);
  });
});
