import type { CSSProperties, ReactNode } from 'react';
import { tileGlyphSize } from './tileGlyph';
import styles from './IconTile.module.css';

interface IconTileProps {
  /** The tile's side, in pixels. */
  size: number;
  /** Draws the glyph at the size it is given, in `currentColor`. */
  glyph: (size: number) => ReactNode;
  /** A fill of its own (`var(--project-indigo)`), under a white glyph; none for a quiet one, for what has no color. */
  fill?: string;
}

/**
 * A glyph centered on a rounded square, as Unity's clients draw a project. Every tile of one size draws its glyph at
 * one size (`tileGlyphSize`), so projects, organizations and servers listed together line up as one column.
 */
export function IconTile({ size, glyph, fill }: IconTileProps) {
  const colors = fill === undefined ? {} : { '--tile-fill': fill, '--tile-glyph': 'var(--project-glyph)' };
  return (
    <span className={styles.tile} style={{ width: size, height: size, ...colors } as CSSProperties} aria-hidden>
      {glyph(tileGlyphSize(size))}
    </span>
  );
}
