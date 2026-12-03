import { filterHaystack } from '../matchesAllWords';

/** The texts a row shows that its list's filter looks through (a branch's name, comment and creator). */
export type TextsOf<T> = (row: T) => readonly string[];

/**
 * Each row's filter text, lower-cased (`filterHaystack`), worked out once per list instead of on every keystroke: the
 * work a filter pass would otherwise repeat for every row, which froze the UI on a list of 100,000 rows. A row's text
 * is made the first time it's asked for (`textAt`), so the first pass builds it as it goes; `buildSome` builds ahead,
 * in idle time, so the first keystroke rarely pays for it.
 */
export class FilterTexts<T> {
  // Sized up front, so a million rows stay one array instead of one grown a row at a time.
  private readonly lowerCased: (string | undefined)[];
  private built = 0;

  constructor(
    readonly rows: readonly T[],
    private readonly textsOf: TextsOf<T>,
  ) {
    this.lowerCased = new Array<string | undefined>(rows.length);
  }

  /** The lower-cased text the filter's words are looked for in, for the row at `index`. */
  textAt(index: number): string {
    return this.lowerCased[index] ?? this.build(index);
  }

  /** Builds the next rows' texts until `shouldStop` says so; true once every row's is built. */
  buildSome(shouldStop: () => boolean): boolean {
    while (this.built < this.rows.length && !shouldStop()) this.textAt(this.built++);
    return this.built === this.rows.length;
  }

  private build(index: number): string {
    const text = filterHaystack(this.textsOf(this.rows[index]!)).toLowerCase();
    this.lowerCased[index] = text;
    return text;
  }
}
