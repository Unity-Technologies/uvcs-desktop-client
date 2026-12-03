import { describe, expect, it } from 'vitest';
import { filteredNow } from '../../testing/filteredNow';
import { EVERYONE_ROW, ME_ROW, peoplePickerRows, peoplePickerTextsOf } from './peoplePickerRows';

const rows = peoplePickerRows(['bo@example.com', 'jane.doe@example.com']);
const foundBy = (me: string | undefined) => (query: string) => filteredNow(rows, peoplePickerTextsOf(me), { query });
const found = foundBy('ana.lopez@example.com');

describe("the people picker's search", () => {
  it('lists Everyone, You, then the people offered while nothing is searched', () => {
    expect(found('  ')).toBe(rows);
    expect(rows).toEqual([EVERYONE_ROW, ME_ROW, 'bo@example.com', 'jane.doe@example.com']);
  });

  it('finds people by the name shown or as stored', () => {
    expect(found('jane doe')).toEqual(['jane.doe@example.com']);
    expect(found('bo@')).toEqual(['bo@example.com']);
  });

  it('finds the user by "You" or by their own name', () => {
    expect(found('you')).toEqual([ME_ROW]);
    expect(found('ana lopez')).toEqual([ME_ROW]);
  });

  it('finds the user only by "You" when the workspace user is unknown', () => {
    expect(foundBy(undefined)('you')).toEqual([ME_ROW]);
    expect(foundBy(undefined)('ana')).toEqual([]);
  });

  it('never finds Everyone by a search', () => {
    expect(found('everyone')).toEqual([]);
  });
});
