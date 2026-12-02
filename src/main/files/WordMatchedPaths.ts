import type { FoundPath } from '@shared/domain/explorer';
import { pathMatchesWords, pathQueryWords } from '@shared/pathWords';

/**
 * The paths that match a query's words (`pathMatchesWords`), in the order the tree lists them, an xlink standing for
 * what matches below it, for a search shown as
 * the tree itself (Choose what to download): unranked, since the tree orders them. Keeps the first `limit`, so a word
 * that matches thousands of items costs the memory of a few; the caller asks one more than it shows, to say there are
 * more. `changed` tells whether an offer since the last `take` added one.
 */
export class WordMatchedPaths {
  private readonly words: string[];
  private readonly found: FoundPath[] = [];
  /** The xlinks offered so far: the tree lists one before what it holds. */
  private readonly xlinks: FoundPath[] = [];
  private changedSinceTake = false;

  constructor(
    query: string,
    private readonly limit: number,
  ) {
    this.words = pathQueryWords(query);
  }

  /**
   * Considers one path; returns whether it was kept. A match below an xlink is kept as the xlink, once: a folder chooser
   * downloads an xlink whole, so its own repository's items aren't picked one by one.
   */
  offer(item: FoundPath): boolean {
    if (item.xlink) this.xlinks.push(item);
    if (this.found.length === this.limit || !pathMatchesWords(item.path, this.words)) return false;
    const kept = this.xlinks.find((xlink) => item.path.startsWith(`${xlink.path}/`)) ?? item;
    if (kept !== item && this.found.some((found) => found.path === kept.path)) return false;
    this.found.push({ ...kept });
    this.changedSinceTake = true;
    return true;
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
