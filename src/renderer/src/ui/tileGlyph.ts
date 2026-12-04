/** The share of a tile its glyph leaves free on each side. */
const TILE_MARGIN = 0.16;

/**
 * The size of the glyph centered on an `IconTile` (`ui/IconTile`) of `tile` pixels: about two thirds of it, and always as even or odd
 * as the tile, so the same whole number of pixels is left on each side. A glyph of the other parity sits half a pixel
 * off center, as a project's cube did on a 16-pixel tile (an 11-pixel glyph).
 */
export function tileGlyphSize(tile: number): number {
  return tile - 2 * Math.round(tile * TILE_MARGIN);
}
