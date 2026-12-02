import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import { IconButton } from './IconButton';
import styles from './SuggestionCard.module.css';

/** The color a suggestion's tile takes: what it's about at a glance. */
export type SuggestionTone = 'accent' | 'neutral' | 'caution' | 'open' | 'merged';

interface SuggestionCardProps {
  icon: ReactNode;
  tone: SuggestionTone;
  title: ReactNode;
  /** The title whole, or more about it, where the card cuts it short. */
  titleTip?: string;
  detail: ReactNode;
  /** Faces before the detail (an `AvatarStack`): who's behind it. */
  people?: ReactNode;
  /** Its buttons, the next move first. */
  actions?: ReactNode;
  /** The buttons go under the words, where several fit: beside them, one keeps the card a single calm row. */
  stacked?: boolean;
  /** A close button, for a suggestion the user may simply not want. */
  onDismiss?: () => void;
  /** What closing it does: "Don't suggest this again". */
  dismissLabel?: string;
}

/**
 * One suggestion of what to do next, as a calm card: a tinted tile, a title saying what's there, one line of detail,
 * and its buttons beside them (under them when there are several, or the card is narrow). It rises into place when it appears.
 */
export function SuggestionCard({ icon, tone, title, titleTip, detail, people, actions, stacked = false, onDismiss, dismissLabel = 'Dismiss' }: SuggestionCardProps) {
  return (
    <div className={styles.frame}>
      <div className={styles.card} data-tone={tone} data-stacked={stacked} role="status">
        <div className={styles.tile}>{icon}</div>
        <div className={styles.text}>
          <div className={styles.title} data-tip={titleTip}>
            {title}
          </div>
          <div className={styles.detail}>
            {people}
            <span className={styles.detailText}>{detail}</span>
          </div>
        </div>
        {actions && <div className={styles.actions}>{actions}</div>}
        {onDismiss && <IconButton className={styles.dismiss} size="small" icon={<X size={13} />} label={dismissLabel} onClick={onDismiss} />}
      </div>
    </div>
  );
}
