/**
 * What Node's compile cache (`boot.ts`) held as the app started: `fresh`, an entry of the running version, which the
 * main module compiled from (a warm launch); `stale`, only entries older than the running version, as on the first
 * launch after an update, when Node compiles again; `none`, nothing yet (Node writes the cache only when the app quits
 * normally, so a launch that was killed leaves none); `off`, no cache at all.
 */
export type CompileCacheState = 'fresh' | 'stale' | 'none' | 'off';

/**
 * Read once the first screen showed, when the cache still holds only what earlier launches wrote. `entriesModified` are
 * the cache's files' modification times, `bundleModified` the running bundle's: an entry written after the bundle was
 * installed or built is one of this version's.
 */
export function compileCacheStateOf({ enabled, entriesModified, bundleModified }: { enabled: boolean; entriesModified: readonly number[]; bundleModified: number }): CompileCacheState {
  if (!enabled) return 'off';
  if (entriesModified.length === 0) return 'none';
  return entriesModified.some((modified) => modified > bundleModified) ? 'fresh' : 'stale';
}
