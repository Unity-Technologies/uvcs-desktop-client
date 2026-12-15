import { describe, expect, it } from 'vitest';
import { activeItemKey, navFit } from './navFit';

describe('navFit', () => {
  it('scrolls the groups from the one named, the ones before it fixed, when expanded', () => {
    expect(navFit({ rail: false, scrollsFrom: 2, sectionCount: 5 })).toEqual({ kind: 'scroll', fixed: 2 });
  });

  it('moves what does not fit into More on the rail, which shows no scrollbar', () => {
    expect(navFit({ rail: true, scrollsFrom: 2, sectionCount: 5 })).toEqual({ kind: 'more' });
  });

  it('moves what does not fit into More in a sidebar that never scrolls (the workspace one)', () => {
    expect(navFit({ rail: false, scrollsFrom: undefined, sectionCount: 5 })).toEqual({ kind: 'more' });
  });

  it('moves into More when no group is left to scroll', () => {
    expect(navFit({ rail: false, scrollsFrom: 2, sectionCount: 2 })).toEqual({ kind: 'more' });
  });
});

describe('activeItemKey', () => {
  it('names the selected item, wherever its group', () => {
    const sections = [{ items: [{ key: 'a' }] }, { items: [{ key: 'b' }, { key: 'c', active: true }] }];
    expect(activeItemKey(sections)).toBe('c');
  });

  it('names none when nothing is selected', () => {
    expect(activeItemKey([{ items: [{ key: 'a', active: false }] }, { items: [] }])).toBeUndefined();
  });
});
