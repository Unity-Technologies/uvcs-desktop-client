import { describe, expect, it } from 'vitest';
import { noMatchesNoun, tableNoticeOf } from './tableNotice';

describe('tableNoticeOf', () => {
  it('shows none while a row shows', () => {
    expect(tableNoticeOf({ rowCount: 3, shownCount: 1, filteringColumns: true })).toBeNull();
  });

  it('shows the view’s own notice when it gave no rows, whatever the columns filter', () => {
    expect(tableNoticeOf({ rowCount: 0, shownCount: 0, filteringColumns: false })).toBe('empty');
    expect(tableNoticeOf({ rowCount: 0, shownCount: 0, filteringColumns: true })).toBe('empty');
  });

  it('says nothing matches when the column filters hid every row', () => {
    expect(tableNoticeOf({ rowCount: 3, shownCount: 0, filteringColumns: true })).toBe('noMatches');
  });
});

describe('noMatchesNoun', () => {
  it('calls the rows by the table’s label, else rows', () => {
    expect(noMatchesNoun('Files')).toBe('files');
    expect(noMatchesNoun(undefined)).toBe('rows');
  });
});
