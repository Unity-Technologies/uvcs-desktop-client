import { Check } from 'lucide-react';
import { Highlight } from '../../ui/Highlight';
import type { PickRow } from './pickRow';
import { PickTileIcon } from './PickTileIcon';
import styles from './Pick.module.css';

/** A name over a quiet line, as the branch lists' rows are. */
export const PICK_ROW_HEIGHT = 44;

/** Every row's tile, the same for a project, an organization, a server and a repository, so they line up as one column. */
export const PICK_ROW_TILE = 20;

/** A choice's row: its tile, its name over what it holds, a check at the end when it is the one picked. */
export function PickRowView({ row, highlighted = false }: { row: PickRow; highlighted?: boolean }) {
  return (
    <span className={styles.choice} data-level={row.level} data-heads={row.heads || undefined}>
      <PickTileIcon tile={row.tile} size={PICK_ROW_TILE} />
      <span className={styles.text}>
        <span className={styles.label}>{highlighted ? <Highlight text={row.label} /> : row.label}</span>
        <span className={styles.detail}>{row.detail}</span>
      </span>
      <span className={styles.check}>{row.picked && <Check size={14} />}</span>
    </span>
  );
}
