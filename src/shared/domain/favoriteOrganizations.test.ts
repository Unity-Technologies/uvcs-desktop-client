import { describe, expect, it } from 'vitest';
import { isFavoriteServer, withFavoriteServer } from './favoriteOrganizations';

describe('favorite organizations', () => {
  it('adds an organization once, and removes it', () => {
    const added = withFavoriteServer(withFavoriteServer([], 'acme@unity', true), 'acme@unity', true);
    expect(added).toEqual(['acme@unity']);
    expect(withFavoriteServer(added, 'acme@unity', false)).toEqual([]);
  });

  it('keeps the other favorites when one changes', () => {
    expect(withFavoriteServer(['acme@unity', 'games@cloud'], 'acme@unity', false)).toEqual(['games@cloud']);
    expect(withFavoriteServer(['acme@unity'], 'games@cloud', true)).toEqual(['acme@unity', 'games@cloud']);
  });

  it('matches a server whatever its case, as cm and links may write it either way', () => {
    expect(isFavoriteServer(['Acme@unity'], 'acme@unity')).toBe(true);
    expect(withFavoriteServer(['Acme@unity'], 'acme@unity', false)).toEqual([]);
  });

  it('tells an organization of Unity from the cloud organization of the same name', () => {
    expect(isFavoriteServer(['acme@unity'], 'acme@cloud')).toBe(false);
  });
});
