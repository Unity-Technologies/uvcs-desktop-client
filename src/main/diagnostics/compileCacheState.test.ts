import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { compileCacheFolder, compileCacheStateOf, otherVersionsIn } from './compileCacheState';

describe('compileCacheStateOf', () => {
  it("is fresh when this version's folder already holds entries: an earlier launch of it wrote them as it quit", () => {
    expect(compileCacheStateOf({ enabled: true, ownEntries: 3, otherVersions: 1 })).toBe('fresh');
  });

  it("is stale on the first launch after an update: only another version's folder holds entries, and Node compiles again", () => {
    expect(compileCacheStateOf({ enabled: true, ownEntries: 0, otherVersions: 1 })).toBe('stale');
  });

  it('is none when nothing was written yet, as after launches that never quit normally, and off when Node keeps none', () => {
    expect(compileCacheStateOf({ enabled: true, ownEntries: 0, otherVersions: 0 })).toBe('none');
    expect(compileCacheStateOf({ enabled: false, ownEntries: 5, otherVersions: 1 })).toBe('off');
  });
});

describe('the compile cache folders', () => {
  it("keeps each version's cache in a folder of its own, so a launch tells this version's entries apart without dates", () => {
    expect(compileCacheFolder(join('data', 'uvcs'), '0.2.9')).toBe(join('data', 'uvcs', 'compile-cache', '0.2.9'));
  });

  it("names what the cache folder holds besides this version's folder: older versions', and what Node wrote there before folders per version", () => {
    expect(otherVersionsIn(['0.2.8', '0.2.9', 'v24.11.0-arm64-1c9f3e2a'], '0.2.9')).toEqual(['0.2.8', 'v24.11.0-arm64-1c9f3e2a']);
    expect(otherVersionsIn(['0.2.9'], '0.2.9')).toEqual([]);
  });
});
