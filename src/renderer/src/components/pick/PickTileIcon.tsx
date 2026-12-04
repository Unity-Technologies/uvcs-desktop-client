import { Globe, Plus } from 'lucide-react';
import { initialOf } from '../../lib/initialOf';
import { IconTile } from '../../ui/IconTile';
import { avatarColor } from '../avatarColor';
import { ProjectIcon } from '../ProjectIcon';
import { ServerIcon } from '../ServerIcon';
import type { PickTile } from './pickRow';
import styles from './Pick.module.css';

/**
 * A picker's tile: a project's cube on its color, a repository's initial on its own, or a place's icon on a quiet tile
 * of the same size.
 */
export function PickTileIcon({ tile, size }: { tile: PickTile; size: number }) {
  switch (tile.kind) {
    case 'project':
      return <ProjectIcon guid={tile.guid} size={size} />;
    case 'projectColor':
      return <ProjectIcon color={tile.color} size={size} />;
    case 'server':
      return <IconTile size={size} glyph={(glyph) => <ServerIcon server={tile.server} size={glyph} />} />;
    case 'everywhere':
      return <IconTile size={size} glyph={(glyph) => <Globe size={glyph} />} />;
    case 'repository':
      return (
        <IconTile
          size={size}
          fill={`var(${avatarColor(tile.spec, tile.name)})`}
          glyph={(glyph) => <span className={styles.initial} style={{ fontSize: glyph }}>{initialOf(tile.name)}</span>}
        />
      );
    case 'newRepository':
      return <IconTile size={size} glyph={(glyph) => <Plus size={glyph} />} />;
  }
}
