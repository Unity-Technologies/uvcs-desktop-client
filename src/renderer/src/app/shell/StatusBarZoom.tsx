import { api } from '../../api/client';
import { hotkey } from '../../lib/shortcutRegistry';
import styles from './StatusBar.module.css';
import { useWindowZoom } from './useWindowZoom';
import { zoomItem } from './zoomItem';

/** The window's zoom at the end of the status bar while it isn't 100% (`zoomItem`); a click goes back to 100%. */
export function StatusBarZoom() {
  const item = zoomItem(useWindowZoom());
  if (!item) return null;

  return (
    <div className={styles.windowZoom}>
      <button className={`${styles.item} ${styles.zoom}`} onClick={() => void api.windows.zoom('reset')} data-tip={item.tip} data-tip-shortcut={hotkey('actualSize')}>
        {item.label}
      </button>
    </div>
  );
}
