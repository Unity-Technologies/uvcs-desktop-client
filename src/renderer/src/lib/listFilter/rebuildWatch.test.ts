import { describe, expect, it } from 'vitest';
import { ListFilter } from './listFilter';
import { REBUILDS_BEFORE_WARNING, RebuildWatch } from './rebuildWatch';

const rows = ['fix crash', 'add hero'];
const textsOf = (row: string) => [row];

function toldOver(renders: number, render: (index: number) => [ListFilter<string>, string, ((row: string) => boolean)?]): number[] {
  const watch = new RebuildWatch<string>();
  const told: number[] = [];
  for (let index = 0; index < renders; index++) {
    const [filter, query, alsoMatches] = render(index);
    if (watch.committed(filter, filter.start({ query, alsoMatches }), query)) told.push(index);
  }
  return told;
}

describe('RebuildWatch', () => {
  it('tells once when every render makes a new filter for the same rows: an inline array or textsOf', () => {
    expect(toldOver(REBUILDS_BEFORE_WARNING + 4, () => [new ListFilter([...rows], textsOf), 'fix'])).toEqual([REBUILDS_BEFORE_WARNING]);
  });

  it('tells once when every render makes a new run of the same filter: an inline alsoMatches', () => {
    const filter = new ListFilter(rows, textsOf);
    expect(toldOver(REBUILDS_BEFORE_WARNING + 4, () => [filter, 'fix', () => true])).toEqual([REBUILDS_BEFORE_WARNING]);
  });

  it('never tells for a list read again, a query typed, or renders that keep the filter and its run', () => {
    expect(toldOver(20, (index) => [new ListFilter([...rows, `row ${index}`], textsOf), 'fix'])).toEqual([]);
    expect(toldOver(20, (index) => [new ListFilter([...rows], textsOf), `fix ${index}`])).toEqual([]);
    const filter = new ListFilter(rows, textsOf);
    const watch = new RebuildWatch<string>();
    const run = filter.start({ query: 'fix' });
    expect(Array.from({ length: 20 }, () => watch.committed(filter, run, 'fix')).some(Boolean)).toBe(false);
  });
});
