import type { FoundPath } from '@shared/domain/explorer';
import { pathMatchesWords, pathQueryWords } from '@shared/pathWords';

/**
 * The paths that match a query's words (`pathMatchesWords`), in the order the tree lists them, for a search shown as
 * the tree itself (Choose what to download): unranked, since the tree orders them. Keeps the first `limit`, so a word
 * that matches thousands of items costs the memory of a few; the caller asks one more than it shows, to say there are
 * more. `changed` tells whether an offer since the last `take` added one.
 */
export class WordMatchedPaths {
  private readonly words: string[];
  private readonly found: FoundPath[] = [];
  private changedSinceTake = false;

  constructor(
    query: string,
    private readonly limit: number,
  ) {
    this.words = pathQueryWords(query);
  }

  /** Considers one path; returns whether it was kept. */
  offer(item: FoundPath): boolean {
    if (this.found.length === this.limit || !pathMatchesWords(item.path, this.words)) return false;
    this.found.push({ path: item.path, isDirectory: item.isDirectory });
    this.changedSinceTake = true;
    return true;
  }

  get changed(): boolean {
    return this.changedSinceTake;
  }

  /** The matches so far, in the order they were offered. */
  take(): FoundPath[] {
    this.changedSinceTake = false;
    return [...this.found];
  }
}
