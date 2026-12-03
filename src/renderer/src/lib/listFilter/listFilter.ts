import { holdsEveryWord, queryWords } from '../matchesAllWords';
import { FilterTexts, type TextsOf } from './filterTexts';

/** What a list is filtered by: the words typed, and the list's other filters (people, statuses, a time range). */
export interface FilterRequest<T> {
  query: string;
  /**
   * The list's other filters, looked at with the words. Pass the same function while they stay the same
   * (`useCallback`): a query that adds to the last one then looks only at the rows that one found (`narrows`).
   */
  alsoMatches?: (row: T) => boolean;
}

/** One filtering of a list, done a slice at a time (`step`), so a list of any size never holds up the UI. */
export interface FilterRun<T> {
  /** Looks at rows until `shouldStop` says so (asked before each row); true once every row is looked at. */
  step(shouldStop: () => boolean): boolean;
  readonly done: boolean;
  /** The rows that match, in the list's order (the same array each time; the list itself when nothing filters). Only once `done`. */
  shown(): readonly T[];
}

interface FinishedRun<T> {
  words: readonly string[];
  alsoMatches: ((row: T) => boolean) | undefined;
  matching: readonly number[];
}

/**
 * The filter of one list: every list filters through one, whatever its size (docs/architecture/lists.md "Filters").
 * A row matches when every word of the query is in one of the texts it shows (`matchesWordFilter`'s rule) and the
 * list's other filters keep it. Each row's text is lower-cased once (`FilterTexts`), and a query that only adds to the
 * last one finished looks only at the rows that one found.
 */
export class ListFilter<T> {
  readonly texts: FilterTexts<T>;
  private lastFinished: FinishedRun<T> | undefined;

  constructor(
    readonly rows: readonly T[],
    textsOf: TextsOf<T>,
  ) {
    this.texts = new FilterTexts(rows, textsOf);
  }

  start({ query, alsoMatches }: FilterRequest<T>): FilterRun<T> {
    const words = queryWords(query);
    if (words.length === 0 && !alsoMatches) return everyRow(this.rows);
    const last = this.lastFinished;
    const candidates = last && last.alsoMatches === alsoMatches && narrows(last.words, words) ? last.matching : undefined;
    return new ListFilterRun(this, words, alsoMatches, candidates, (finished) => (this.lastFinished = finished));
  }
}

/**
 * Whether every row matching `next` matches `previous` too, so `next` needs to look only at the rows `previous` found:
 * each word of `previous` is inside a word of `next` ("fix" → "fixe", "fix" → "fix crash").
 */
export function narrows(previous: readonly string[], next: readonly string[]): boolean {
  return previous.every((word) => next.some((longer) => longer.includes(word)));
}

function everyRow<T>(rows: readonly T[]): FilterRun<T> {
  return { step: () => true, done: true, shown: () => rows };
}

class ListFilterRun<T> implements FilterRun<T> {
  private readonly matching: number[] = [];
  private next = 0;
  private shownRows: readonly T[] | undefined;

  constructor(
    private readonly filter: ListFilter<T>,
    private readonly words: readonly string[],
    private readonly alsoMatches: ((row: T) => boolean) | undefined,
    // The rows to look at, by index: the last run's matches when this one narrows it, else every row.
    private readonly candidates: readonly number[] | undefined,
    private readonly onFinished: (finished: FinishedRun<T>) => void,
  ) {}

  get done(): boolean {
    return this.next === this.candidateCount();
  }

  step(shouldStop: () => boolean): boolean {
    const { rows, texts } = this.filter;
    const count = this.candidateCount();
    const wasDone = this.done;
    while (this.next < count && !shouldStop()) {
      const index = this.candidates ? this.candidates[this.next]! : this.next;
      this.next++;
      if (this.alsoMatches && !this.alsoMatches(rows[index]!)) continue;
      if (this.words.length > 0 && !holdsEveryWord(texts.textAt(index), this.words)) continue;
      this.matching.push(index);
    }
    if (this.done && !wasDone) this.onFinished({ words: this.words, alsoMatches: this.alsoMatches, matching: this.matching });
    return this.done;
  }

  shown(): readonly T[] {
    if (!this.done) throw new Error('A filter run shows its rows only once it has looked at every row.');
    const { rows } = this.filter;
    this.shownRows ??= this.matching.map((index) => rows[index]!);
    return this.shownRows;
  }

  private candidateCount(): number {
    return this.candidates ? this.candidates.length : this.filter.rows.length;
  }
}
