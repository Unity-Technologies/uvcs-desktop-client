import { DATE_BUCKETS, dateBucket, NAME_BUCKETS, nameBucket, SIZE_BUCKETS, sizeBucket } from '../../lib/filterBuckets';
import { displayName } from '../../lib/userName';
import type { ColumnFilter } from './column';

/** The filters most columns share, so a column of the same kind filters alike in every list. */

/** By the text the cell shows; blank text is None. */
export function textFilter<Row>(text: (row: Row) => string | number | null | undefined): ColumnFilter<Row> {
  return {
    valueOf: (row) => {
      const value = text(row);
      return value === null || value === undefined || String(value).trim() === '' ? null : String(value);
    },
  };
}

/** By a comment's first line, as the cell shows it; no comment is None. */
export function commentFilter<Row>(comment: (row: Row) => string): ColumnFilter<Row> {
  return textFilter((row) => comment(row).split(/\r?\n/, 1)[0]!.trim());
}

/** By the person's name as shown. */
export function userFilter<Row>(user: (row: Row) => string | undefined): ColumnFilter<Row> {
  return textFilter((row) => {
    const name = user(row);
    return name && displayName(name);
  });
}

/** By each person's name as shown, for a row holding several (a review's reviewers). */
export function usersFilter<Row>(users: (row: Row) => readonly string[]): ColumnFilter<Row> {
  return { valueOf: (row) => users(row).map(displayName) };
}

/** By how long ago, as of when the rows are filtered (`dateBucket`). */
export function dateFilter<Row>(date: (row: Row) => string | undefined): ColumnFilter<Row> {
  return {
    valueOf: (row, now) => {
      const value = date(row);
      return value ? dateBucket(value, now) : null;
    },
    order: DATE_BUCKETS,
  };
}

/** By how big (`sizeBucket`); a row without a size (a folder) is None. */
export function sizeFilter<Row>(bytes: (row: Row) => number | null): ColumnFilter<Row> {
  return {
    valueOf: (row) => {
      const value = bytes(row);
      return value === null ? null : sizeBucket(value);
    },
    order: SIZE_BUCKETS,
  };
}

/** By the first letter of a name (`nameBucket`), for names too many to list one by one, as a folder's files are. */
export function nameFilter<Row>(name: (row: Row) => string): ColumnFilter<Row> {
  return { valueOf: (row) => nameBucket(name(row)), order: NAME_BUCKETS };
}
