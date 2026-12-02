import { ChevronDown } from 'lucide-react';
import { forwardRef, type ButtonHTMLAttributes } from 'react';
import type { PickTrigger } from './pickRow';
import { PickTileIcon } from './PickTileIcon';
import styles from './Pick.module.css';

/** The button's tile, smaller than a row's to sit in a field's height. */
const TRIGGER_TILE = 16;

interface PickButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, PickTrigger {}

/** A picker's button: shaped as a field, the choice's tile and name, a chevron. */
export const PickButton = forwardRef<HTMLButtonElement, PickButtonProps>(function PickButton({ tile, label, ...rest }, ref) {
  return (
    <button ref={ref} type="button" className={styles.trigger} {...rest}>
      <PickTileIcon tile={tile} size={TRIGGER_TILE} />
      <span className={styles.triggerLabel}>{label}</span>
      <ChevronDown size={13} className={styles.chevron} />
    </button>
  );
});
