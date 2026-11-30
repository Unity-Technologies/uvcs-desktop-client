import { describe, expect, it } from 'vitest';
import { dateBucket, nameBucket, sizeBucket } from './filterBuckets';

describe('nameBucket', () => {
  it.each([
    ['2024-notes.md', '0–9'],
    ['app.ts', 'A–H'],
    ['Hello', 'A–H'],
    ['Éclair.png', 'A–H'],
    ['index.html', 'I–P'],
    ['zip', 'Q–Z'],
    ['.gitignore', 'Other'],
    ['日本語.txt', 'Other'],
    ['', 'Other'],
  ])('puts %s in %s', (name, bucket) => {
    expect(nameBucket(name)).toBe(bucket);
  });
});

describe('sizeBucket', () => {
  it.each([
    [0, 'Empty (0 KB)'],
    [1, 'Tiny (0–16 KB)'],
    [16 * 1024 - 1, 'Tiny (0–16 KB)'],
    [16 * 1024, 'Small (16 KB–1 MB)'],
    [1024 ** 2, 'Medium (1–128 MB)'],
    [128 * 1024 ** 2, 'Large (128 MB–1 GB)'],
    [1024 ** 3, 'Huge (1–4 GB)'],
    [4 * 1024 ** 3, 'Gigantic (over 4 GB)'],
  ])('puts %d bytes in %s', (bytes, bucket) => {
    expect(sizeBucket(bytes)).toBe(bucket);
  });
});

describe('dateBucket', () => {
  // A Wednesday afternoon, in the time zone the test runs in.
  const now = new Date(2026, 10, 18, 15, 0);
  const at = (month: number, day: number, hour = 12, year = 2026): string => new Date(year, month, day, hour).toISOString();

  it.each([
    [at(10, 18, 0), 'Today'],
    [at(10, 19), 'Today'],
    [at(10, 17, 23), 'Yesterday'],
    [at(10, 16), 'Earlier this week'],
    [at(10, 15), 'Last week'],
    [at(10, 9), 'Last week'],
    [at(10, 8), 'Earlier this month'],
    [at(9, 1), 'Last month'],
    [at(8, 30), 'Earlier this year'],
    [at(0, 1, 0), 'Earlier this year'],
    [at(11, 31, 23, 2025), 'A long time ago'],
  ])('puts %s in %s', (date, bucket) => {
    expect(dateBucket(date, now)).toBe(bucket);
  });

  it('puts last week before this month in Last week', () => {
    const secondOfDecember = new Date(2026, 11, 2, 9);
    expect(dateBucket(at(10, 25), secondOfDecember)).toBe('Last week');
  });

  it('reads no bucket from a date it can’t read', () => {
    expect(dateBucket('', now)).toBeNull();
  });
});
