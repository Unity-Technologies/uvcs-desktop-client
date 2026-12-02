import { describe, expect, it } from 'vitest';
import type { HeaderlessColumn } from './column';
import { rowActionsColumnOf } from './rowActionsColumn';

const column = (id: string, options: Partial<HeaderlessColumn<string>> = {}): HeaderlessColumn<string> => ({ id, header: id, render: (row) => row, ...options });

describe('the cell that places the selected row\'s "…"', () => {
  it('is the items\' column while it is the only one shown: a list of files', () => {
    expect(rowActionsColumnOf([column('path', { holdsRowActions: true })])?.id).toBe('path');
  });

  it('is none once other columns show (Files with its details hidden): the "…" sits over the row\'s end', () => {
    expect(rowActionsColumnOf([column('name', { holdsRowActions: true }), column('date', { width: 112 })])).toBeUndefined();
  });

  it('is none in a table of other things', () => {
    expect(rowActionsColumnOf([column('name'), column('comment', { grow: 2 }), column('date', { width: 100 })])).toBeUndefined();
    expect(rowActionsColumnOf([])).toBeUndefined();
  });
});
