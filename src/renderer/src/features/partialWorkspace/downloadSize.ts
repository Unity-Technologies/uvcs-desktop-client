import type { FilesSize, TreeItem } from '@shared/domain/explorer';
import type { PartialRule } from '@shared/domain/workspace';
import { formatSize } from '../../lib/formatDate';
import { parentOf } from '../../lib/paths';
import { formatCount, pluralize } from '../../lib/text';

/** The paths Apply downloads, files and folders, in the rules' order. */
export function downloadedPaths(rules: readonly PartialRule[]): string[] {
  return rules.filter((rule) => rule.load).map((rule) => rule.path);
}

/**
 * The size of what Apply downloads when every path is a file the folder listings already read, sizes and all. Null
 * when one is a folder or an xlink: only the whole tree's listing tells the files below it (`sizeOfRepositoryPaths`).
 */
export function sizeFromListings(paths: readonly string[], listings: ReadonlyMap<string, readonly TreeItem[]>): FilesSize | null {
  let bytes = 0;
  for (const path of paths) {
    const item = listings.get(parentOf(path))?.find((listed) => listed.path === path);
    if (!item || item.itemType === 'directory' || item.itemType === 'xlink') return null;
    bytes += item.size;
  }
  return { files: paths.length, bytes };
}

/**
 * Whether the size needs the whole tree's listing: something is downloaded that the listings can't sum, and there's a
 * tree to read. Picks of files alone never cost that listing.
 */
export function readsTreeSize(paths: readonly string[], fromListings: FilesSize | null, changeset: number | null): boolean {
  return paths.length > 0 && fromListings === null && changeset !== null;
}

/** The size of what Apply downloads, as the footer shows it: undefined while counting, or when it can't be told. */
export interface DownloadSize {
  size: FilesSize | undefined;
  counting: boolean;
}

/** A read of the whole tree's size of the paths: `current` once it is of the paths chosen now, not those before. */
export interface SizeRead {
  current: boolean;
  data: FilesSize | undefined;
  failed: boolean;
}

/**
 * What the footer shows of the download's size: the listings' sum when they tell it; else the tree's read once it is
 * of the paths chosen now (`read`, null when nothing is downloaded or there's no tree to read). A failed read leaves
 * the size untold.
 */
export function downloadSizeOf(fromListings: FilesSize | null, read: SizeRead | null): DownloadSize {
  if (fromListings) return { size: fromListings, counting: false };
  if (!read || (read.current && read.failed)) return { size: undefined, counting: false };
  if (read.current && read.data) return { size: read.data, counting: false };
  return { size: undefined, counting: true };
}

/**
 * What Apply will do, in a few words: the files it downloads and their size, and how many items it removes. Until the
 * size is told, or when nothing it downloads holds a file, it counts the items it downloads, and says while it counts.
 */
export function downloadSummary(rules: readonly PartialRule[], { size, counting }: DownloadSize): string {
  const downloads = downloadedPaths(rules).length;
  const removals = rules.length - downloads;
  if (downloads === 0 && removals === 0) return 'No changes';
  if (downloads === 0) return `${pluralize(removals, 'item')} to remove`;
  const downloading = `${downloadedText(downloads, size)} to download`;
  const summary = removals === 0 ? downloading : `${downloading}, ${formatCount(removals)} to remove`;
  return counting ? `${summary} (counting files…)` : summary;
}

function downloadedText(items: number, size: FilesSize | undefined): string {
  if (!size || size.files === 0) return pluralize(items, 'item');
  return `${pluralize(size.files, 'file')} (${formatSize(size.bytes)})`;
}
