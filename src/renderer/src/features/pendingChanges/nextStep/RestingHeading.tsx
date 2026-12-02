import type { ReactNode } from 'react';
import styles from './NothingPending.module.css';

interface RestingHeadingProps {
  icon: ReactNode;
  /** `success`: the icon in the success color, for what just went well. */
  tone?: 'success';
  title: ReactNode;
  description?: ReactNode;
  /** Beside the title, at the end: Copy link after a check-in. */
  action?: ReactNode;
  /** Said to a screen reader as it appears: what just went well, not the resting state. */
  announced?: boolean;
}

/** The heading of Changes with nothing pending: what's true now, left-aligned over the suggestions under it. */
export function RestingHeading({ icon, tone, title, description, action, announced = false }: RestingHeadingProps) {
  return (
    <header className={styles.heading} role={announced ? 'status' : undefined}>
      <div className={styles.icon} data-tone={tone}>
        {icon}
      </div>
      <div className={styles.words}>
        <h2 className={styles.title}>{title}</h2>
        {description && <p className={styles.description}>{description}</p>}
      </div>
      {action && <div className={styles.headingAction}>{action}</div>}
    </header>
  );
}
