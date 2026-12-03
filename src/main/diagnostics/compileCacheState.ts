import { join } from 'node:path';

/** The folder in the user data folder that holds Node's compile cache, one folder per version of the app inside. */
const COMPILE_CACHE_FOLDER = 'compile-cache';

/**
 * Where this version of the app keeps Node's compile cache (`boot.ts`): a folder of its own, so a launch tells whether
 * the cache holds this version's code by whether the folder holds entries, never by dates (an installer keeps its build
 * times, and inside app.asar a file's times are the archive's).
 */
export function compileCacheFolder(userDataFolder: string, appVersion: string): string {
  return join(userDataFolder, COMPILE_CACHE_FOLDER, appVersion);
}

/** The folder that holds every version's compile cache. */
export function compileCacheRoot(userDataFolder: string): string {
  return join(userDataFolder, COMPILE_CACHE_FOLDER);
}

/**
 * What the compile cache folder holds besides this version's folder: older versions' folders, and what Node wrote there
 * before the cache was kept per version. Removed once the first screen showed, as nothing reads them again.
 */
export function otherVersionsIn(names: readonly string[], appVersion: string): string[] {
  return names.filter((name) => name !== appVersion);
}

/**
 * What Node's compile cache held as the app started: `fresh`, entries of the running version, which the main module
 * compiled from (a warm launch); `stale`, only other versions', as on the first launch after an update, when Node
 * compiles again; `none`, nothing yet (Node writes the cache only when the app quits normally, so a launch that was
 * killed leaves none); `off`, no cache at all.
 */
export type CompileCacheState = 'fresh' | 'stale' | 'none' | 'off';

/**
 * Read once the first screen showed, when the cache still holds only what earlier launches wrote: how many files this
 * version's folder holds (`ownEntries`), and how many other versions' are beside it.
 */
export function compileCacheStateOf({ enabled, ownEntries, otherVersions }: { enabled: boolean; ownEntries: number; otherVersions: number }): CompileCacheState {
  if (!enabled) return 'off';
  if (ownEntries > 0) return 'fresh';
  return otherVersions > 0 ? 'stale' : 'none';
}
