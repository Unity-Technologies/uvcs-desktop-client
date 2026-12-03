import { describe, expect, it } from 'vitest';
import { filteredNow } from '../../testing/filteredNow';
import type { Column, ColumnFilter } from './column';
import {
  columnFilterLabel,
  columnFilterOptions,
  columnFilterTexts,
  headerFilterOf,
  hiddenRowKeys,
  isFilteringColumns,
  NO_COLUMN_FILTERS,
  NO_VALUE,
  rowsShownByColumnFilters,
  withColumnValue,
  withColumnValues,
  type ColumnFilterTree,
} from './columnFilters';

interface Row {
  name: string;
  kind: string | null;
  depth: number;
  folded?: boolean;
}

const row = (name: string, kind: string | null, depth = 0, folded = false): Row => ({ name, kind, depth, folded });
const byKind: ColumnFilter<Row> = { valueOf: (candidate) => candidate.kind };
const column = (id: string, filter: ColumnFilter<Row>): Column<Row> => ({ id, header: id, render: () => null, filter });
const KIND = column('kind', byKind);
const FIRST_LETTER = column('letter', { valueOf: (candidate) => candidate.name[0]!.toUpperCase() });
const TREE: ColumnFilterTree<Row> = { depthOf: (candidate) => candidate.depth, isFolded: (candidate) => candidate.folded ?? false };

const NOW = new Date(2026, 10, 30, 12);
const names = (rows: readonly Row[]): string[] => rows.map((candidate) => candidate.name);

describe('columnFilterOptions', () => {
  it('offers each value once, by name, and None last', () => {
    const rows = [row('a', 'png'), row('b', null), row('c', 'cs'), row('d', 'png')];
    expect(columnFilterOptions(rows, byKind, NOW)).toEqual(['cs', 'png', NO_VALUE]);
  });

  it('offers buckets in their order, then the values out of it by name', () => {
    const filter: ColumnFilter<Row> = { valueOf: (candidate) => candidate.kind, order: ['Small', 'Large'] };
    const rows = [row('a', 'Large'), row('b', 'Other'), row('c', 'Small'), row('d', 'Another')];
    expect(columnFilterOptions(rows, filter, NOW)).toEqual(['Small', 'Large', 'Another', 'Other']);
  });

  it('keeps offering a checked value no row holds any more, so it can be unchecked', () => {
    expect(columnFilterOptions([row('a', 'png')], byKind, NOW, ['jpg'])).toEqual(['jpg', 'png']);
  });

  it('sorts numbers as people read them', () => {
    expect(columnFilterOptions([row('a', '10'), row('b', '9')], byKind, NOW)).toEqual(['9', '10']);
  });
});

describe('columnFilterLabel', () => {
  it('calls a row without a value None', () => {
    expect(columnFilterLabel(NO_VALUE)).toBe('None');
    expect(columnFilterLabel('png')).toBe('png');
  });
});

describe("a column's list's search", () => {
  const values = ['png', 'PSD', NO_VALUE];
  const found = (query: string) => filteredNow(values, columnFilterTexts, { query });

  it('finds a value by what the list calls it, in any case', () => {
    expect(found('psd')).toEqual(['PSD']);
    expect(found('none')).toEqual([NO_VALUE]);
  });

  it('keeps every value while nothing is searched', () => {
    expect(found('  ')).toBe(values);
  });
});

describe('withColumnValue', () => {
  it('checks and unchecks values, and drops a column left with none', () => {
    const one = withColumnValue(NO_COLUMN_FILTERS, 'kind', 'png', true);
    const two = withColumnValue(one, 'kind', 'cs', true);
    expect(two).toEqual({ kind: ['png', 'cs'] });
    expect(withColumnValue(withColumnValue(two, 'kind', 'png', false), 'kind', 'cs', false)).toEqual({});
  });

  it('checks a value once', () => {
    expect(withColumnValue({ kind: ['png'] }, 'kind', 'png', true)).toEqual({ kind: ['png'] });
  });
});

describe('withColumnValues', () => {
  it('replaces a column’s values and leaves the others', () => {
    expect(withColumnValues({ kind: ['png'], letter: ['A'] }, 'kind', ['cs'])).toEqual({ kind: ['cs'], letter: ['A'] });
    expect(withColumnValues({ kind: ['png'], letter: ['A'] }, 'kind', [])).toEqual({ letter: ['A'] });
  });
});

describe('isFilteringColumns', () => {
  it('is on while a column has a value checked', () => {
    expect(isFilteringColumns(NO_COLUMN_FILTERS)).toBe(false);
    expect(isFilteringColumns({ kind: ['png'] })).toBe(true);
  });
});

describe('rowsShownByColumnFilters', () => {
  const rows = [row('alpha', 'png'), row('beta', 'cs'), row('apex', 'cs'), row('none', null)];

  it('shows every row while no filter is on', () => {
    expect(rowsShownByColumnFilters(rows, [KIND], NO_COLUMN_FILTERS, NOW)).toBe(rows);
  });

  it('shows the rows holding any checked value of a column', () => {
    expect(names(rowsShownByColumnFilters(rows, [KIND], { kind: ['png', NO_VALUE] }, NOW))).toEqual(['alpha', 'none']);
  });

  it('shows the rows every filtered column keeps', () => {
    expect(names(rowsShownByColumnFilters(rows, [KIND, FIRST_LETTER], { kind: ['cs'], letter: ['A'] }, NOW))).toEqual(['apex']);
  });

  it('shows a row holding several values while any of them is checked', () => {
    const tags = column('tags', { valueOf: (candidate) => candidate.kind?.split(',') ?? [] });
    const tagged = [row('both', 'red,blue'), row('red', 'red'), row('untagged', null)];
    expect(names(rowsShownByColumnFilters(tagged, [tags], { tags: ['blue'] }, NOW))).toEqual(['both']);
    expect(columnFilterOptions(tagged, tags.filter, NOW)).toEqual(['blue', 'red', NO_VALUE]);
  });

  it('ignores a filter on a column the table no longer has', () => {
    expect(rowsShownByColumnFilters(rows, [KIND], { gone: ['x'] }, NOW)).toBe(rows);
  });

  it('ignores the filters of headerless columns, which have none', () => {
    const headerless = { id: 'kind', header: 'Kind', render: () => null };
    expect(rowsShownByColumnFilters(rows, [headerless], { kind: ['png'] }, NOW)).toBe(rows);
  });

  describe('in a tree', () => {
    const tree = [
      row('src', 'folder', 0),
      row('app.cs', 'cs', 1),
      row('art', 'folder', 1),
      row('logo.png', 'png', 2),
      row('docs', 'folder', 0),
      row('readme.md', 'md', 1),
      row('assets', 'folder', 0, true),
      row('top.png', 'png', 0),
    ];

    it('keeps the folders leading to a match, and folded ones, which may hold one', () => {
      expect(names(rowsShownByColumnFilters(tree, [KIND], { kind: ['png'] }, NOW, TREE))).toEqual(['src', 'art', 'logo.png', 'assets', 'top.png']);
    });

    it('drops an unfolded folder with nothing kept below it', () => {
      expect(names(rowsShownByColumnFilters(tree, [KIND], { kind: ['md'] }, NOW, TREE))).toEqual(['docs', 'readme.md', 'assets']);
    });

    it('keeps a folder that matches itself', () => {
      expect(names(rowsShownByColumnFilters(tree, [KIND], { kind: ['folder'] }, NOW, TREE))).toEqual(['src', 'art', 'docs', 'assets']);
    });
  });
});

describe('headerFilterOf', () => {
  it('names the filter after its column, or its own name when the column has no title', () => {
    expect(headerFilterOf(KIND, false)).toEqual({ filter: byKind, name: 'kind' });
    const avatar = { ...column('avatar', { ...byKind, name: 'Author' }), header: '' };
    expect(headerFilterOf(avatar, false)?.name).toBe('Author');
  });

  it('offers none for a column without a filter, or while the titles are hidden', () => {
    expect(headerFilterOf({ id: 'kind', header: 'Kind', render: () => null }, false)).toBeNull();
    expect(headerFilterOf(KIND, true)).toBeNull();
  });
});

describe('hiddenRowKeys', () => {
  it('lists the rows the filters left out', () => {
    const rows = [row('a', 'cs'), row('b', 'png'), row('c', 'cs')];
    expect(hiddenRowKeys(rows, rowsShownByColumnFilters(rows, [KIND], { kind: ['cs'] }, NOW), (candidate) => candidate.name)).toEqual(new Set(['b']));
  });
});
