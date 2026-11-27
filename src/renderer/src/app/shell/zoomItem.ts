import { formatShortcut } from '../../lib/shortcuts';

export interface ZoomItem {
  label: string;
  tip: string;
  sub: string;
}

/**
 * The status bar's zoom item: shown only while the window isn't at 100%, and a click goes back to it. The tip names
 * View ▸ Actual Size's shortcut, which the View menu owns, so it isn't in the shortcut registry.
 */
export function zoomItem(factor: number, mac: boolean): ZoomItem | undefined {
  const percent = Math.round(factor * 100);
  if (percent === 100) return undefined;
  return { label: `${percent}%`, tip: 'Zoom back to 100%', sub: `Actual Size, ${formatShortcut('mod+0', mac).join('')}` };
}
