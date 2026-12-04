export interface ZoomItem {
  label: string;
  tip: string;
}

/** The status bar's zoom item: shown only while the window isn't at 100%, and a click goes back to it. */
export function zoomItem(factor: number): ZoomItem | undefined {
  const percent = Math.round(factor * 100);
  if (percent === 100) return undefined;
  return { label: `${percent}%`, tip: 'Zoom back to 100%' };
}
