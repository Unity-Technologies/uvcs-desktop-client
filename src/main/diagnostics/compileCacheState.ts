// Imported by `boot.ts` before the compile cache is on: it imports nothing but `node:path`, and reads no file.
import { join } from 'node:path';

/** The folder in the user data folder that holds Node's compile cache, one folder per version of the app inside. */
const COMPILE_CACHE_FOLDER = 'compile-cache';

/**
 * What names this version's compile cache folder: the app's version and Electron's, as upgrading Electron changes
 * Node, and with it what the cache holds.
 */
export function compileCacheKey(appVersion: string, electronVersion: string): string {
  return `${appVersion}-electron-${electronVersion}`;
}

/**
 * Where this version of the app keeps Node's compile cache (`boot.ts`): a folder of its own (`compileCacheKey`), so a
 * launch tells whether the cache holds this version's code by whether the folder holds entries, never by dates (an
 * installer keeps its build times, and inside app.asar a file's times are the archive's).
 */
export function compileCacheFolder(userDataFolder: string, cacheKey: string): string {
  return join(compileCacheRoot(userDataFolder), cacheKey);
}

/** The folder that holds every version's compile cache. */
export function compileCacheRoot(userDataFolder: string): string {
  return join(userDataFolder, COMPILE_CACHE_FOLDER);
}

/**
 * What the compile cache folder holds besides this version's folder: older versions' folders, and what Node wrote there
 * before the cache was kept per version.
 */
export function otherVersionsIn(names: readonly string[], cacheKey: string): string[] {
  return names.filter((name) => name !== cacheKey);
}

/**
 * What Node's compile cache held as the app started: `fresh`, entries of the running version, which the main module
 * compiled from (a warm launch); `stale`, only other versions', as on the first launch after an update, when Node
 * compiles again; `none`, nothing yet (Node writes the cache only when the app quits normally, so a launch that was
 * killed leaves none); `off`, no cache at all; `notJudged`, a build run from the repository, whose bundle changes with
 * every build under one version, so its folder's entries say nothing.
 */
export type CompileCacheState = 'fresh' | 'stale' | 'none' | 'off' | 'notJudged';

/**
 * Read once the start-up record is written, when the cache still holds only what earlier launches wrote: how many files
 * this version's folder holds (`ownEntries`), and how many other versions' are beside it. `judged`: the app is the
 * installed one.
 */
export function compileCacheStateOf({
  enabled,
  judged,
  ownEntries,
  otherVersions,
}: {
  enabled: boolean;
  judged: boolean;
  ownEntries: number;
  otherVersions: number;
}): CompileCacheState {
  if (!enabled) return 'off';
  if (!judged) return 'notJudged';
  if (ownEntries > 0) return 'fresh';
  return otherVersions > 0 ? 'stale' : 'none';
}
