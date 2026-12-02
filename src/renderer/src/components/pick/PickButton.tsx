import { ChevronDown } from 'lucide-react';
import { forwardRef, type ButtonHTMLAttributes } from 'react';
import type { PickTrigger } from './pickRow';
import { PickTileIcon } from './PickTileIcon';
import styles from './Pick.module.css';

/** The button's tile, smaller than a row's to sit in a field's height. */
const TRIGGER_TILE = 16;

interface PickButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** The choice picked; none shows `placeholder`. */
  picked: PickTrigger | undefined;
  placeholder?: string;
  /** As wide as its container: a dialog's field. */
  fill?: boolean;
  /** Fixed by what opened it: shown as a read-only field, with no chevron, and never opening; still focusable, so it's read. */
  readOnly?: boolean;
}

/** A picker's button: shaped as a field, the choice's tile and name, a chevron. */
export const PickButton = forwardRef<HTMLButtonElement, PickButtonProps>(function PickButton({ picked, placeholder, fill, readOnly, disabled, ...rest }, ref) {
  return (
    <button
      ref={ref}
      type="button"
      className={styles.trigger}
      data-fill={fill || undefined}
      data-read-only={readOnly || undefined}
      disabled={disabled}
      aria-disabled={readOnly || undefined}
      {...rest}
    >
      {picked && <PickTileIcon tile={picked.tile} size={TRIGGER_TILE} />}
      <span className={styles.triggerLabel} data-placeholder={picked ? undefined : true}>
        {picked?.label ?? placeholder}
      </span>
      {!readOnly && <ChevronDown size={13} className={styles.chevron} />}
    </button>
  );
});
