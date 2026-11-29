import { startingZoomIn } from '@shared/startingZoom';
import { useEffect, useState } from 'react';

/** The window's zoom factor (1 at 100%): the one it opened at, then each change (`pageZoomChanged`). */
export function useWindowZoom(): number {
  const [zoom, setZoom] = useState(() => startingZoomIn(location.search));
  useEffect(() => window.uvcs.on('pageZoomChanged', (event) => setZoom(event.zoom)), []);
  return zoom;
}
