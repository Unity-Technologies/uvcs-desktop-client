import { filterHaystack } from '../matchesAllWords';

/** The texts a row shows that its list's filter looks through (a branch's name, comment and creator). */
export type TextsOf<T> = (row: T) => readonly string[];

/**
 * Each row's filter text, lower-cased (`filterHaystack`), worked out once per list instead of on every keystroke: the
 * work a filter pass would otherwise repeat for every row, which froze the UI on a list of 100,000 rows. A row's text
 * is made the first time it's asked for (`textAt`), so the first pass builds it as it goes, and a list nobody filters
 * keeps no second copy of its texts.
 */
export class FilterTexts<T> {
  // Made by the first row asked for, sized up front, so a million rows stay one array instead of one grown a row at a
  // time, and a list nobody filters holds none.
  private lowerCased: (string | undefined)[] | undefined;

  constructor(
    readonly rows: readonly T[],
    private readonly textsOf: TextsOf<T>,
  ) {}

  /** The lower-cased text the filter's words are looked for in, for the row at `index`. */
  textAt(index: number): string {
    this.lowerCased ??= new Array<string | undefined>(this.rows.length);
    return (this.lowerCased[index] ??= filterHaystack(this.textsOf(this.rows[index]!)).toLowerCase());
  }
}
