import { describe, expect, it } from 'vitest';
import { tileGlyphSize } from './tileGlyph';

describe('tileGlyphSize', () => {
  it('leaves the same whole number of pixels on each side of the glyph', () => {
    for (const tile of [13, 14, 15, 16, 17, 18, 20, 24, 32]) {
      const margin = (tile - tileGlyphSize(tile)) / 2;
      expect(Number.isInteger(margin)).toBe(true);
    }
  });

  it('draws the glyph at about two thirds of the tile', () => {
    expect(tileGlyphSize(16)).toBe(10);
    expect(tileGlyphSize(18)).toBe(12);
    expect(tileGlyphSize(20)).toBe(14);
  });
});
