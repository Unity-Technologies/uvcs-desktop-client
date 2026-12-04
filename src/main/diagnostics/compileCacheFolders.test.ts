import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readCompileCacheState, removeOtherCompileCaches } from './compileCacheFolders';
import { compileCacheKey } from './compileCacheState';

const KEY = compileCacheKey('0.2.9', '44.10.0');
const OLDER = compileCacheKey('0.2.8', '44.9.0');
/** What Node wrote straight into the cache folder before it was kept per version. */
const OLD_LAYOUT = 'v24.11.0-arm64-1c9f3e2a';

/** A user data folder of its own, with these files under its compile cache folder (paths relative to it). */
function userData(files: string[][] = []): string {
  const folder = mkdtempSync(join(tmpdir(), 'uvcs-compile-cache-'));
  for (const parts of files) {
    const file = join(folder, 'compile-cache', ...parts);
    mkdirSync(join(file, '..'), { recursive: true });
    writeFileSync(file, 'cached');
  }
  return folder;
}

const judged = (userDataFolder: string) => readCompileCacheState({ userDataFolder, cacheKey: KEY, enabled: true, judged: true });

describe('readCompileCacheState', () => {
  it("is fresh when this version's folder holds files, in the folder Node tags inside it", async () => {
    expect(await judged(userData([[KEY, 'node-tag', 'entry']]))).toBe('fresh');
  });

  it("is stale when this version's folder is empty beside an older version's", async () => {
    const folder = userData([[OLDER, 'node-tag', 'entry']]);
    mkdirSync(join(folder, 'compile-cache', KEY, 'node-tag'), { recursive: true });

    expect(await judged(folder)).toBe('stale');
  });

  it('is none when there is no cache folder yet', async () => {
    expect(await judged(userData())).toBe('none');
  });

  it('reads nothing when not judged or off', async () => {
    const folder = userData([[KEY, 'entry']]);
    expect(await readCompileCacheState({ userDataFolder: folder, cacheKey: KEY, enabled: true, judged: false })).toBe('notJudged');
    expect(await readCompileCacheState({ userDataFolder: folder, cacheKey: KEY, enabled: false, judged: true })).toBe('off');
  });
});

describe('removeOtherCompileCaches', () => {
  it("removes older versions' folders and the old layout's, keeping this version's folder and files", async () => {
    const folder = userData([[KEY, 'node-tag', 'entry'], [OLDER, 'node-tag', 'entry'], [OLD_LAYOUT, 'entry']]);

    await removeOtherCompileCaches({ userDataFolder: folder, cacheKey: KEY });

    expect(existsSync(join(folder, 'compile-cache', OLDER))).toBe(false);
    expect(existsSync(join(folder, 'compile-cache', OLD_LAYOUT))).toBe(false);
    expect(existsSync(join(folder, 'compile-cache', KEY, 'node-tag', 'entry'))).toBe(true);
  });

  it('leaves a folder it cannot remove for the next launch, without failing, and goes on with the others', async () => {
    const folder = userData([[OLDER, 'entry'], [OLD_LAYOUT, 'entry']]);
    const tried: string[] = [];

    await removeOtherCompileCaches({
      userDataFolder: folder,
      cacheKey: KEY,
      remove: async (path) => {
        tried.push(path);
        throw new Error('EBUSY: resource busy or locked');
      },
    });

    expect(tried.sort()).toEqual([join(folder, 'compile-cache', OLDER), join(folder, 'compile-cache', OLD_LAYOUT)].sort());
  });

  it('does nothing when there is no cache folder', async () => {
    await expect(removeOtherCompileCaches({ userDataFolder: userData(), cacheKey: KEY })).resolves.toBeUndefined();
  });
});
