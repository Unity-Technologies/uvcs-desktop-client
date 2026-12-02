import { Globe } from 'lucide-react';
import { ProjectIcon } from '../../components/ProjectIcon';
import { ServerIcon } from '../../components/ServerIcon';
import { IconTile } from '../../ui/IconTile';
import type { PickTile } from './pickFilterRows';

/** A picker's tile: a project's cube on its color, or a place's icon on a quiet tile of the same size. */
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
  }
}
