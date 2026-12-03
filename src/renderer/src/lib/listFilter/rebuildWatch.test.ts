import { describe, expect, it } from 'vitest';
import { REBUILDS_BEFORE_WARNING, RebuildWatch } from './rebuildWatch';

const rows = ['fix crash', 'add hero'];

describe('RebuildWatch', () => {
  it('tells once when every render makes the filter again for the same rows', () => {
    const watch = new RebuildWatch<string>();
    watch.committed(rows, true);
    const told = Array.from({ length: REBUILDS_BEFORE_WARNING + 3 }, () => watch.committed([...rows], true));
    expect(told.filter(Boolean)).toHaveLength(1);
    expect(told.indexOf(true)).toBe(REBUILDS_BEFORE_WARNING - 1);
  });

  it('never tells for a list read again, nor for renders that keep the filter', () => {
    const watch = new RebuildWatch<string>();
    expect(Array.from({ length: 20 }, (_, i) => watch.committed([...rows, `row ${i}`], true)).some(Boolean)).toBe(false);
    expect(Array.from({ length: 20 }, (_, i) => watch.committed(rows, i % 2 === 0)).some(Boolean)).toBe(false);
  });
});
