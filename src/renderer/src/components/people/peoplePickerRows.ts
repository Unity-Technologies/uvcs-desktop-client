import type { TextsOf } from '../../lib/listFilter/filterTexts';
import { displayName, userFilterTexts } from '../../lib/userName';

/** The rows that aren't people by name; no user name holds a control character. */
export const EVERYONE_ROW = '\u0000everyone';
export const ME_ROW = '\u0000me';

const NO_TEXTS: readonly string[] = [];

/** The people picker's rows: Everyone and You at the top, then the people it offers (`offeredPeople`). */
export function peoplePickerRows(offered: readonly string[]): string[] {
  return [EVERYONE_ROW, ME_ROW, ...offered];
}

/**
 * What the people picker's search looks through in a row: a person's name, as shown and as stored
 * (`userFilterTexts`); "You" and the user's own name for the user's row; nothing for Everyone, which only shows while
 * nothing is searched.
 */
export function peoplePickerTextsOf(me: string | undefined): TextsOf<string> {
  const meTexts = ['You', ...(me ? [displayName(me)] : [])];
  return (row) => (row === EVERYONE_ROW ? NO_TEXTS : row === ME_ROW ? meTexts : userFilterTexts(row));
}
