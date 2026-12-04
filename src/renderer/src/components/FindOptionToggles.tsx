import type { ReactNode } from 'react';
import type { FindOptions } from '@shared/textSearch';
import { Tooltip } from '../ui/Tooltip';
import styles from './FindOptionToggles.module.css';

/** The search's options, each drawn as the letters it stands for, as code editors draw them. */
const TOGGLES: { option: keyof FindOptions; label: string; glyph: ReactNode }[] = [
  { option: 'matchCase', label: 'Match case', glyph: 'Aa' },
  { option: 'wholeWord', label: 'Match whole words', glyph: <span className={styles.underlined}>ab</span> },
  { option: 'regex', label: 'Use regular expression', glyph: '.*' },
];

/** How a search matches text (`FindOptions`): the diff's Find and Find in files alike. */
export function FindOptionToggles({ options, onChange, className }: { options: FindOptions; onChange: (options: FindOptions) => void; className?: string }) {
  return (
    <div className={className}>
      {TOGGLES.map(({ option, label, glyph }) => (
        <Tooltip key={option} content={label}>
          <button type="button" className={styles.toggle} aria-label={label} aria-pressed={options[option]} onClick={() => onChange({ ...options, [option]: !options[option] })}>
            {glyph}
          </button>
        </Tooltip>
      ))}
    </div>
  );
}
