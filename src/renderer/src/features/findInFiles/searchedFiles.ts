import type { FindInFilesScope } from '@shared/domain/findInFiles';
import type { FoundFileHeader } from './findResultRows';

/**
 * The files Find in files searches, as the list beside it shows them (docs/features/find-in-files.md): a diff's
 * entries (`diffSearchedFiles`) or the workspace's pending changes (`changesSearchedFiles`). What the pane needs of
 * them, whichever they are.
 */
export interface SearchedFiles<T> {
  /** What the main process searches: the files the list shows, in its order. */
  scope: FindInFilesScope;
  /** A file by its path in the list, which the results name it by. */
  byPath: ReadonlyMap<string, T>;
  /** How a file found heads its lines in the results: as its list shows it. */
  headerOf: (item: T) => FoundFileHeader;
  /** How many files a search reads: the list's files, never a folder or a link. */
  fileCount: number;
  /** What the files are, after "Find text in the 4 files of": "this diff", "your changes". */
  whose: string;
}
