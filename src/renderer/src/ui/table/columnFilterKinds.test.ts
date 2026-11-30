import { describe, expect, it } from 'vitest';
import { commentFilter, dateFilter, nameFilter, sizeFilter, textFilter, userFilter, usersFilter } from './columnFilterKinds';

/** A Monday at noon, in the computer's time zone. */
const NOW = new Date(2026, 10, 30, 12);

describe('textFilter', () => {
  const filter = textFilter((value: string | number | null | undefined) => value);

  it('offers the text, numbers as text', () => {
    expect(filter.valueOf('main', NOW)).toBe('main');
    expect(filter.valueOf(42, NOW)).toBe('42');
  });

  it('calls blank or missing text None', () => {
    expect(filter.valueOf('  ', NOW)).toBeNull();
    expect(filter.valueOf(null, NOW)).toBeNull();
    expect(filter.valueOf(undefined, NOW)).toBeNull();
  });
});

describe('commentFilter', () => {
  const filter = commentFilter((comment: string) => comment);

  it('offers a comment’s first line, as the cell shows it', () => {
    expect(filter.valueOf('Fix the build\r\n\r\nIt failed on Windows', NOW)).toBe('Fix the build');
  });

  it('calls no comment None', () => {
    expect(filter.valueOf('', NOW)).toBeNull();
  });
});

describe('userFilter', () => {
  it('offers the name shown', () => {
    const filter = userFilter((user: string) => user);
    expect(filter.valueOf('ana.diaz@example.com', NOW)).toBe('Ana Diaz');
    expect(filter.valueOf('', NOW)).toBeNull();
  });
});

describe('usersFilter', () => {
  it('offers each person by the name shown', () => {
    expect(usersFilter((users: string[]) => users).valueOf(['ana.diaz', 'bo'], NOW)).toEqual(['Ana Diaz', 'Bo']);
  });
});

describe('sizeFilter', () => {
  it('offers sizes as buckets, and no size as None', () => {
    const filter = sizeFilter((bytes: number | null) => bytes);
    expect(filter.valueOf(0, NOW)).toBe('Empty (0 KB)');
    expect(filter.valueOf(null, NOW)).toBeNull();
    expect(filter.order?.[0]).toBe('Empty (0 KB)');
  });
});

describe('nameFilter', () => {
  it('offers names by their first letter, buckets in order', () => {
    const filter = nameFilter((name: string) => name);
    expect(filter.valueOf('readme.md', NOW)).toBe('Q–Z');
    expect(filter.order).toEqual(['0–9', 'A–H', 'I–P', 'Q–Z', 'Other']);
  });
});

describe('dateFilter', () => {
  const filter = dateFilter((date: string | undefined) => date);

  it('groups dates by how long before the moment the rows are filtered', () => {
    expect(filter.valueOf(new Date(2026, 10, 30, 8).toISOString(), NOW)).toBe('Today');
    expect(filter.valueOf(new Date(2026, 10, 29, 23).toISOString(), NOW)).toBe('Yesterday');
    expect(filter.valueOf(new Date(2026, 10, 25).toISOString(), NOW)).toBe('Last week');
    expect(filter.order?.[0]).toBe('Today');
  });

  it('calls no date None', () => {
    expect(filter.valueOf(undefined, NOW)).toBeNull();
    expect(filter.valueOf('', NOW)).toBeNull();
  });
});
