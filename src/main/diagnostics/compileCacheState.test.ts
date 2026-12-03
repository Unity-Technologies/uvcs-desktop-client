import { describe, expect, it } from 'vitest';
import { compileCacheStateOf } from './compileCacheState';

const BUNDLE_MODIFIED = 1_780_000_000_000;

describe('compileCacheStateOf', () => {
  it('is fresh when an entry was written after the running version was installed: its code compiled from the cache', () => {
    expect(compileCacheStateOf({ enabled: true, entriesModified: [BUNDLE_MODIFIED - 86_400_000, BUNDLE_MODIFIED + 60_000], bundleModified: BUNDLE_MODIFIED })).toBe('fresh');
  });

  it("is stale on the first launch after an update: the entries are the version before's, and Node compiles again", () => {
    expect(compileCacheStateOf({ enabled: true, entriesModified: [BUNDLE_MODIFIED - 86_400_000], bundleModified: BUNDLE_MODIFIED })).toBe('stale');
  });

  it('is none when nothing was written yet, as after launches that never quit normally, and off when Node keeps none', () => {
    expect(compileCacheStateOf({ enabled: true, entriesModified: [], bundleModified: BUNDLE_MODIFIED })).toBe('none');
    expect(compileCacheStateOf({ enabled: false, entriesModified: [], bundleModified: BUNDLE_MODIFIED })).toBe('off');
  });
});
