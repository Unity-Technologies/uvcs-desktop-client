import { useMemo, useState } from 'react';
import type { TextsOf } from '../../lib/listFilter/filterTexts';
import { useListFilter } from '../../lib/listFilter/useListFilter';
import { PickButton } from '../../components/pick/PickButton';
import type { PickRow, PickTrigger } from '../../components/pick/pickRow';
import { PICK_ROW_HEIGHT, PickRowView } from '../../components/pick/PickRowView';
import { FilterPopover } from '../../ui/FilterPopover';
import { PickList } from '../../ui/PickList';
import styles from './PickFilter.module.css';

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
  /** What the search looks through in a choice (`useListFilter`); kept between renders. */
  textsOf: TextsOf<Choice>;
  /** The rows to show from the choices the search found, such as a project under its organization; those found without it. Kept between renders. */
  shownOf?: (choices: readonly Choice[], found: readonly Choice[]) => readonly Choice[];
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
export function PickFilter<Choice>({ trigger, name, rowsLabel, all, choices, textsOf, shownOf, rowOf, placeholder, empty, onPick }: PickFilterProps<Choice>) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const { shown: found, shownQuery } = useListFilter(choices, textsOf, search);
  const shown = useMemo(() => (shownOf ? shownOf(choices, found) : found), [shownOf, choices, found]);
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
      trigger={<PickButton picked={trigger} aria-label={`${name}: ${trigger.label}`} />}
    >
      <PickList
        inPopover
        items={shown}
        itemKey={(choice) => rowOf(choice).key}
        search={search}
        shownQuery={shownQuery}
        onSearchChange={setSearch}
        placeholder={placeholder}
        label={rowsLabel}
        onPick={choose}
        rowHeight={PICK_ROW_HEIGHT}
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
