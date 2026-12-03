import { readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { compileCacheFolder, compileCacheRoot, compileCacheStateOf, otherVersionsIn, type CompileCacheState } from './compileCacheState';

interface CompileCacheFolders {
  userDataFolder: string;
  /** This version's (`compileCacheKey`). */
  cacheKey: string;
}

/**
 * What Node's compile cache (`boot.ts`) held from earlier launches: files in this version's own folder (in the folder
 * Node tags inside it), or only in other versions' (`compileCacheStateOf`). Read only for the installed app
 * (`judged`); a cache that can't be read counts as none.
 */
export async function readCompileCacheState({ userDataFolder, cacheKey, enabled, judged }: CompileCacheFolders & { enabled: boolean; judged: boolean }): Promise<CompileCacheState> {
  if (!enabled || !judged) return compileCacheStateOf({ enabled, judged, ownEntries: 0, otherVersions: 0 });
  const ownEntries = await readdir(compileCacheFolder(userDataFolder, cacheKey), { recursive: true, withFileTypes: true }).then(
    (entries) => entries.filter((entry) => entry.isFile()).length,
    () => 0,
  );
  const otherVersions = (await otherCompileCacheFolders({ userDataFolder, cacheKey })).length;
  return compileCacheStateOf({ enabled, judged, ownEntries, otherVersions });
}

/**
 * Removes the compile caches other versions left (and what Node wrote before the cache was kept per version), which
 * nothing reads again. Only the installed app removes them: a build run from the repository shares the user data
 * folder with it. A folder that can't go (held open on Windows) stays for the next launch.
 */
export async function removeOtherCompileCaches({ userDataFolder, cacheKey, remove = removeFolder }: CompileCacheFolders & { remove?: (path: string) => Promise<void> }): Promise<void> {
  for (const folder of await otherCompileCacheFolders({ userDataFolder, cacheKey })) await remove(folder).catch(() => undefined);
}

async function otherCompileCacheFolders({ userDataFolder, cacheKey }: CompileCacheFolders): Promise<string[]> {
  const root = compileCacheRoot(userDataFolder);
  const names = await readdir(root).catch((): string[] => []);
  return otherVersionsIn(names, cacheKey).map((name) => join(root, name));
}

function removeFolder(path: string): Promise<void> {
  return rm(path, { recursive: true, force: true });
}
