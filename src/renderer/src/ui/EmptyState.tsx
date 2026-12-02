import type { ReactNode } from 'react';
import styles from './EmptyState.module.css';

interface EmptyStateProps {
  icon?: ReactNode;
  /** `success`: the icon in the success color, for what just went well ("Checked in cs:4"). */
  tone?: 'success';
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  /** The action is a card, wider than the description. */
  wideAction?: boolean;
}

export function EmptyState({ icon, tone, title, description, action, wideAction = false }: EmptyStateProps) {
  return (
    <div className={styles.empty}>
      {icon && <div className={styles.icon} data-tone={tone}>{icon}</div>}
      <div className={styles.title}>{title}</div>
      {description && <div className={styles.description}>{description}</div>}
      {action && <div className={styles.action} data-wide={wideAction}>{action}</div>}
    </div>
  );
}
