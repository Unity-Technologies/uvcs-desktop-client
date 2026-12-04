import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { compileCacheFolder, compileCacheKey, compileCacheStateOf, otherVersionsIn } from './compileCacheState';

const KEY = compileCacheKey('0.2.9', '44.10.0');

describe('compileCacheStateOf', () => {
  it("is fresh when this version's folder already holds entries: an earlier launch of it wrote them as it quit", () => {
    expect(compileCacheStateOf({ enabled: true, judged: true, ownEntries: 3, otherVersions: 1 })).toBe('fresh');
  });

  it("is stale on the first launch after an update: only another version's folder holds entries, and Node compiles again", () => {
    expect(compileCacheStateOf({ enabled: true, judged: true, ownEntries: 0, otherVersions: 1 })).toBe('stale');
  });

  it('is none when nothing was written yet, as after launches that never quit normally, and off when Node keeps none', () => {
    expect(compileCacheStateOf({ enabled: true, judged: true, ownEntries: 0, otherVersions: 0 })).toBe('none');
    expect(compileCacheStateOf({ enabled: false, judged: true, ownEntries: 5, otherVersions: 1 })).toBe('off');
  });

  it('judges nothing for a build run from the repository, whose bundle changes with every build under one version', () => {
    expect(compileCacheStateOf({ enabled: true, judged: false, ownEntries: 3, otherVersions: 0 })).toBe('notJudged');
  });
});

describe('the compile cache folders', () => {
  it("keeps each version's cache in a folder of its own, named by the app's and Electron's versions, as an Electron upgrade changes Node", () => {
    expect(KEY).toBe('0.2.9-electron-44.10.0');
    expect(compileCacheFolder(join('data', 'uvcs'), KEY)).toBe(join('data', 'uvcs', 'compile-cache', '0.2.9-electron-44.10.0'));
  });

  it("names what the cache folder holds besides this version's folder: older versions', and what Node wrote there before folders per version", () => {
    expect(otherVersionsIn(['0.2.8-electron-44.9.0', KEY, 'v24.11.0-arm64-1c9f3e2a'], KEY)).toEqual(['0.2.8-electron-44.9.0', 'v24.11.0-arm64-1c9f3e2a']);
    expect(otherVersionsIn([KEY], KEY)).toEqual([]);
  });
});
