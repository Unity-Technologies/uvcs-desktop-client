import { api } from '../../api/client';
import { isMac } from '../../lib/platform';
import styles from './StatusBar.module.css';
import { useWindowZoom } from './useWindowZoom';
import { zoomItem } from './zoomItem';

/** The window's zoom while it isn't 100% (`zoomItem`); a click goes back to 100%. */
export function StatusBarZoom() {
  const item = zoomItem(useWindowZoom(), isMac);
  if (!item) return null;

  return (
    <button className={`${styles.item} ${styles.zoom}`} onClick={() => void api.windows.resetZoom()} data-tip={item.tip} data-tip-sub={item.sub}>
      {item.label}
    </button>
  );
}
