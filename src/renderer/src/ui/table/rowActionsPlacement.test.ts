import { describe, expect, it } from 'vitest';
import type { ActionsColumn, HeaderlessColumn } from './column';
import { rowActionsPlacementOf } from './rowActionsPlacement';

const column = (id: string, options: Partial<HeaderlessColumn<string>> = {}): HeaderlessColumn<string> => ({ id, header: id, render: (row) => row, ...options });
const buttons: ActionsColumn<string> = { id: 'sync', header: '', actions: true, width: 180, align: 'end', render: (row) => row };

describe('where a table row\'s "…" goes', () => {
  it('before the items\' tags and status in a list of files, its items\' column shown alone', () => {
    expect(rowActionsPlacementOf([column('path', { holdsRowActions: true })])).toEqual({ place: 'beforeMarks', columnId: 'path' });
  });

  it('over the row\'s end once other columns show (Files with its details hidden), the last cell fading under it', () => {
    expect(rowActionsPlacementOf([column('name', { holdsRowActions: true }), column('date', { width: 112 })])).toEqual({ place: 'overContent', columnId: 'date' });
  });

  it('over the row\'s end in a table of things', () => {
    expect(rowActionsPlacementOf([column('name'), column('comment', { grow: 2 }), column('date', { width: 100 })])).toEqual({ place: 'overContent', columnId: 'date' });
  });

  it('after a last column of buttons, never over them (Sync\'s Push and Pull)', () => {
    expect(rowActionsPlacementOf([column('repository'), buttons])).toEqual({ place: 'inline', columnId: 'sync' });
  });

  it('after a last column aligned to its end, never over its value (Files\' Size)', () => {
    expect(rowActionsPlacementOf([column('name'), column('size', { width: 80, align: 'end' })])).toEqual({ place: 'inline', columnId: 'size' });
  });

  it('nowhere in a table without columns', () => {
    expect(rowActionsPlacementOf([])).toBeUndefined();
  });
});
