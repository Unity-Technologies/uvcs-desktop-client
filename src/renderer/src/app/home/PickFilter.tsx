import { Check, ChevronDown } from 'lucide-react';
import { forwardRef, useMemo, useState, type ButtonHTMLAttributes } from 'react';
import { FilterPopover } from '../../ui/FilterPopover';
import { Highlight } from '../../ui/Highlight';
import { PickList } from '../../ui/PickList';
import type { PickRow, PickTrigger } from './pickFilterRows';
import { PickTileIcon } from './PickTileIcon';
import styles from './PickFilter.module.css';

/** A name over a quiet line, as the branch lists' rows are. */
const ROW_HEIGHT = 44;
/** Every row's tile, the same for a project, an organization and a server, so they line up as one column. */
const ROW_TILE = 20;
/** The button's tile, smaller to sit in a field's height. */
const TRIGGER_TILE = 16;

interface PickFilterProps<Choice> {
  /** What the button shows: the choice picked, or the one that filters nothing. */
  trigger: PickTrigger;
  /** What the filter picks, for screen readers: "Project", "Place". */
  name: string;
  /** What its rows are, for screen readers: "Projects", "Places". */
  rowsLabel: string;
  /** The row that filters nothing ("All projects", "Everywhere"), pinned above the choices. */
  all: PickRow;
  choices: readonly Choice[];
  /** The choices `search` finds, in the order the list shows them. */
  matching: (choices: readonly Choice[], search: string) => Choice[];
  rowOf: (choice: Choice) => PickRow;
  placeholder: string;
  empty: string;
  /** The choice picked, or none for the one that filters nothing. */
  onPick: (choice: Choice | null) => void;
}

/**
 * The home screen's pickers of one of many by name (a Unity project, a place): a field-like button showing the choice,
 * opening a popover with a search across its top, the choice that filters nothing pinned under it, then every choice
 * the search finds, the one picked checked, only the rows in view rendered.
 */
export function PickFilter<Choice>({ trigger, name, rowsLabel, all, choices, matching, rowOf, placeholder, empty, onPick }: PickFilterProps<Choice>) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const shown = useMemo(() => matching(choices, search), [matching, choices, search]);
  const choose = (choice: Choice | null): void => {
    setOpen(false);
    setSearch('');
    onPick(choice);
  };

  return (
    <FilterPopover
      open={open}
      onOpenChange={setOpen}
      width={320}
      trigger={<PickButton tile={trigger.tile} label={trigger.label} aria-label={`${name}: ${trigger.label}`} />}
    >
      <PickList
        inPopover
        items={shown}
        itemKey={(choice) => rowOf(choice).key}
        search={search}
        onSearchChange={setSearch}
        placeholder={placeholder}
        label={rowsLabel}
        onPick={choose}
        rowHeight={ROW_HEIGHT}
        empty={empty}
        note={
          <div className={styles.pinned}>
            <button type="button" className={styles.all} role="menuitemradio" aria-checked={all.picked} onClick={() => choose(null)}>
              <PickRowView row={all} />
            </button>
          </div>
        }
        renderItem={(choice) => <PickRowView row={rowOf(choice)} highlighted />}
      />
    </FilterPopover>
  );
}

/** A choice's row: its tile, its name over what it holds, a check at the end when it is the one picked. */
function PickRowView({ row, highlighted = false }: { row: PickRow; highlighted?: boolean }) {
  return (
    <span className={styles.choice} data-level={row.level} data-heads={row.heads || undefined}>
      <PickTileIcon tile={row.tile} size={ROW_TILE} />
      <span className={styles.text}>
        <span className={styles.label}>{highlighted ? <Highlight text={row.label} /> : row.label}</span>
        <span className={styles.detail}>{row.detail}</span>
      </span>
      <span className={styles.check}>{row.picked && <Check size={14} />}</span>
    </span>
  );
}

interface PickButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, PickTrigger {}

/** The picker's button: shaped as the search field beside it, the choice's tile and name, a chevron. */
const PickButton = forwardRef<HTMLButtonElement, PickButtonProps>(function PickButton({ tile, label, ...rest }, ref) {
  return (
    <button ref={ref} type="button" className={styles.trigger} {...rest}>
      <PickTileIcon tile={tile} size={TRIGGER_TILE} />
      <span className={styles.triggerLabel}>{label}</span>
      <ChevronDown size={13} className={styles.chevron} />
    </button>
  );
});
