import { describe, expect, it } from 'vitest';
import { ListFilter } from './listFilter';
import { shownWhileFiltering } from './shownWhileFiltering';

const textsOf = (row: string) => [row];
const rows = ['fix crash', 'add hero', 'fix jump'];

describe('shownWhileFiltering', () => {
  it('shows what the run found, by its query, once it is done', () => {
    const filter = new ListFilter(rows, textsOf);
    const run = filter.start({ query: 'fix' });
    run.step(() => false);
    expect(shownWhileFiltering(run, filter, 'fix', undefined)).toEqual({ rows: ['fix crash', 'fix jump'], query: 'fix', filter });
  });

  it('keeps what the same list showed last while a run is still filtering it', () => {
    const filter = new ListFilter(rows, textsOf);
    const last = { rows: ['fix crash', 'fix jump'], query: 'fix', filter };
    const run = filter.start({ query: 'fix j' });
    expect(shownWhileFiltering(run, filter, 'fix j', last)).toBe(last);
  });

  it('keeps what a list read again showed under the same query until the new rows are filtered: a refresh never flashes the whole list', () => {
    const before = new ListFilter(rows, textsOf);
    const last = { rows: ['fix crash', 'fix jump'], query: 'fix', filter: before };
    const readAgain = new ListFilter([...rows, 'fix menu'], textsOf);
    expect(shownWhileFiltering(readAgain.start({ query: 'fix' }), readAgain, 'fix', last)).toBe(last);
  });

  it("shows a new list unfiltered until it's filtered under another query, never the rows found by the one before", () => {
    const before = new ListFilter(rows, textsOf);
    const readAgain = new ListFilter([...rows, 'fix menu'], textsOf);
    const shown = shownWhileFiltering(readAgain.start({ query: 'fix' }), readAgain, 'fix', { rows: [], query: '', filter: before });
    expect(shown).toEqual({ rows: readAgain.rows, query: '', filter: readAgain });
  });

  it('shows a list unfiltered while it is first filtered', () => {
    const filter = new ListFilter(rows, textsOf);
    expect(shownWhileFiltering(filter.start({ query: 'fix' }), filter, 'fix', undefined)).toEqual({ rows, query: '', filter });
  });
});
