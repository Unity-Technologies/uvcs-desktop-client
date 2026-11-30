import { describe, expect, it } from 'vitest';
import { commentFilter, nameFilter, sizeFilter, textFilter, userFilter, usersFilter } from './columnFilterKinds';

describe('textFilter', () => {
  const filter = textFilter((value: string | number | null | undefined) => value);

  it('offers the text, numbers as text', () => {
    expect(filter.valueOf('main')).toBe('main');
    expect(filter.valueOf(42)).toBe('42');
  });

  it('calls blank or missing text None', () => {
    expect(filter.valueOf('  ')).toBeNull();
    expect(filter.valueOf(null)).toBeNull();
    expect(filter.valueOf(undefined)).toBeNull();
  });
});

describe('commentFilter', () => {
  const filter = commentFilter((comment: string) => comment);

  it('offers a comment’s first line, as the cell shows it', () => {
    expect(filter.valueOf('Fix the build\r\n\r\nIt failed on Windows')).toBe('Fix the build');
  });

  it('calls no comment None', () => {
    expect(filter.valueOf('')).toBeNull();
  });
});

describe('userFilter', () => {
  it('offers the name shown', () => {
    const filter = userFilter((user: string) => user);
    expect(filter.valueOf('ana.diaz@example.com')).toBe('Ana Diaz');
    expect(filter.valueOf('')).toBeNull();
  });
});

describe('usersFilter', () => {
  it('offers each person by the name shown', () => {
    expect(usersFilter((users: string[]) => users).valueOf(['ana.diaz', 'bo'])).toEqual(['Ana Diaz', 'Bo']);
  });
});

describe('sizeFilter', () => {
  it('offers sizes as buckets, and no size as None', () => {
    const filter = sizeFilter((bytes: number | null) => bytes);
    expect(filter.valueOf(0)).toBe('Empty (0 KB)');
    expect(filter.valueOf(null)).toBeNull();
    expect(filter.order?.[0]).toBe('Empty (0 KB)');
  });
});

describe('nameFilter', () => {
  it('offers names by their first letter, buckets in order', () => {
    const filter = nameFilter((name: string) => name);
    expect(filter.valueOf('readme.md')).toBe('Q–Z');
    expect(filter.order).toEqual(['0–9', 'A–H', 'I–P', 'Q–Z', 'Other']);
  });
});
