import { useMemo, useRef, useState } from 'react';
import { useListFilter } from '../../lib/listFilter/useListFilter';
import { EVERYONE, isEveryone, MAX_PICKED_PEOPLE, MINE, offeredPeople, onlyPerson, togglePerson, withMine, type PeoplePick } from '../../lib/peopleFilter';
import { pluralize } from '../../lib/text';
import { FilterChecklist } from '../../ui/FilterChecklist';
import { Highlight } from '../../ui/Highlight';
import { EVERYONE_ROW, ME_ROW, peoplePickerRows, peoplePickerTextsOf } from './peoplePickerRows';
import { PersonRow } from './PersonRow';
import styles from './PeopleFilter.module.css';

interface PeoplePickerProps {
  value: PeoplePick;
  onChange: (pick: PeoplePick) => void;
  people: readonly string[];
  me: string | undefined;
}

/**
 * The people filter's popover: Everyone and You at the top, then everyone else in the list, those picked first as the
 * popover opened (rows don't jump while picking). Typing finds people by the name shown or as stored.
 */
export function PeoplePicker({ value, onChange, people, me }: PeoplePickerProps) {
  const [search, setSearch] = useState('');
  const pickedOnOpen = useRef(value).current;
  const offered = useMemo(() => offeredPeople(people, pickedOnOpen, me), [people, pickedOnOpen, me]);
  const allRows = useMemo(() => peoplePickerRows(offered), [offered]);
  const textsOf = useMemo(() => peoplePickerTextsOf(me), [me]);
  const { shown: rows, shownQuery } = useListFilter(allRows, textsOf, search);

  const isChecked = (row: string): boolean => (row === EVERYONE_ROW ? isEveryone(value) : row === ME_ROW ? value.mine : value.others.includes(row));
  const toggle = (row: string): void => {
    if (row === EVERYONE_ROW) onChange(EVERYONE);
    else if (row === ME_ROW) onChange(withMine(value, !value.mine));
    else onChange(togglePerson(value, row, me));
  };
  const only = (row: string): void => onChange(row === EVERYONE_ROW ? EVERYONE : row === ME_ROW ? MINE : onlyPerson(row, me));
  const full = value.others.length >= MAX_PICKED_PEOPLE;

  return (
    <FilterChecklist
      rows={rows}
      search={search}
      shownQuery={shownQuery}
      onSearchChange={setSearch}
      placeholder="Find people"
      label="People"
      isChecked={isChecked}
      onToggle={toggle}
      onOnly={only}
      renderRow={(row) =>
        row === EVERYONE_ROW ? (
          <span className={styles.everyone}>Everyone</span>
        ) : row === ME_ROW ? (
          me ? <PersonRow user={me} name="You" /> : <Highlight text="You" />
        ) : (
          <PersonRow user={row} />
        )
      }
      summary={
        !isEveryone(value) ? (
          <>
            <span>{full ? `${MAX_PICKED_PEOPLE} people at most` : pickedCount(value)}</span>
            <button type="button" className={styles.clear} onClick={() => onChange(EVERYONE)}>
              Clear
            </button>
          </>
        ) : undefined
      }
      empty={<>No one matches “{shownQuery.trim()}”</>}
      footer={offered.length === 0 && !search.trim() && !isEveryone(value) ? 'Others show here once the list shows everyone’s rows.' : undefined}
    />
  );
}

function pickedCount(pick: PeoplePick): string {
  const count = pick.others.length + (pick.mine ? 1 : 0);
  return `${pluralize(count, 'person', 'people')} picked`;
}
