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
  /** The xlinks offered so far: the tree lists one before what it holds. */
  private readonly xlinks: string[] = [];
  private changedSinceTake = false;

  constructor(
    query: string,
    private readonly limit: number,
  ) {
    this.words = pathQueryWords(query);
  }

  /** Considers one path; returns whether it was kept. A match below an xlink names the xlinks above it. */
  offer(item: FoundPath): boolean {
    const kept = this.found.length < this.limit && pathMatchesWords(item.path, this.words);
    if (kept) {
      const xlinksAbove = this.xlinks.filter((xlink) => item.path.startsWith(`${xlink}/`));
      this.found.push(xlinksAbove.length > 0 ? { ...item, xlinksAbove } : { ...item });
      this.changedSinceTake = true;
    }
    if (item.xlink) this.xlinks.push(item.path);
    return kept;
  }

  /** Whether it holds all it keeps: no path read further can change what it found. */
  get done(): boolean {
    return this.found.length === this.limit;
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
