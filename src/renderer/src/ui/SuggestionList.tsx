import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import { IconButton } from './IconButton';
import { Kbd } from './Kbd';
import styles from './SuggestionList.module.css';

/** The color a suggestion's icon takes: what it's about at a glance. */
export type SuggestionTone = 'accent' | 'neutral' | 'caution' | 'open' | 'merged';

/** Suggestions of what to do next, one framed list of rows (`SuggestionRow`). */
export function SuggestionList({ children }: { children: ReactNode }) {
  return (
    <div className={styles.list} role="list">
      {children}
    </div>
  );
}

interface SuggestionRowProps {
  icon: ReactNode;
  tone: SuggestionTone;
  title: ReactNode;
  /** The title whole, or more about it, where the row cuts it short. */
  titleTip?: string;
  /** The soft second line: what it's about, who's behind it, how else to do it. */
  detail: ReactNode;
  /** Faces before the detail (an `AvatarStack`): who's behind it. */
  people?: ReactNode;
  /** The shortcut that does the same, as key caps at the end of the detail: the keyboard learned along the way. */
  shortcut?: string;
  /** Its buttons, the next move first. */
  actions?: ReactNode;
  /** The buttons go under the words, where several fit: beside them, one keeps the row a single line. */
  stacked?: boolean;
  /** It holds the user back until done: the accent's wash says "this first". */
  highlighted?: boolean;
  /** A close button, for a suggestion the user may simply not want. */
  onDismiss?: () => void;
  /** What closing it does: "Don't suggest this again". */
  dismissLabel?: string;
}

/**
 * One suggestion, always two lines: a title saying what it does, then a soft line of detail with its shortcut; its
 * icon on a tile in the tone's color, and its buttons beside them (under them when there are several, or the list is narrow).
 */
export function SuggestionRow({ icon, tone, title, titleTip, detail, people, shortcut, actions, stacked = false, highlighted = false, onDismiss, dismissLabel = 'Dismiss' }: SuggestionRowProps) {
  return (
    <div className={styles.frame} role="listitem">
      <div className={styles.row} data-tone={tone} data-stacked={stacked} data-highlighted={highlighted}>
        <div className={styles.tile}>{icon}</div>
        <div className={styles.text}>
          <div className={styles.title} data-tip={titleTip}>
            {title}
          </div>
          <div className={styles.detail}>
            {people}
            <span className={styles.detailText}>{detail}</span>
            {shortcut && (
              <>
                <span aria-hidden>·</span>
                <Kbd keys={shortcut} />
              </>
            )}
          </div>
        </div>
        {actions && <div className={styles.actions}>{actions}</div>}
        {onDismiss && <IconButton className={styles.dismiss} size="small" icon={<X size={13} />} label={dismissLabel} onClick={onDismiss} />}
      </div>
    </div>
  );
}
