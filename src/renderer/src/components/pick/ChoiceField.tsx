import { useId, useMemo, useRef, useState, type ReactNode } from 'react';
import type { TextsOf } from '../../lib/listFilter/filterTexts';
import { useListFilter } from '../../lib/listFilter/useListFilter';
import { FilterPopover } from '../../ui/FilterPopover';
import { PickList } from '../../ui/PickList';
import { FieldFrame, type FieldChrome } from '../../ui/TextField';
import { PickButton } from './PickButton';
import { opensList, searchAfterKey, searchTypedOn } from './pickFieldKeys';
import type { PickRow, PickTrigger } from './pickRow';
import { PICK_ROW_HEIGHT, PickRowView } from './PickRowView';

const NO_CHOICES: readonly never[] = [];

interface ChoiceFieldProps<Choice> extends FieldChrome {
  /** What the button shows: the choice picked, or none for `placeholder`. */
  picked: PickTrigger | undefined;
  placeholder: string;
  /** What can be picked, in the order the list shows them. */
  choices: readonly Choice[];
  /** What the search looks through in a choice (`useListFilter`); kept between renders. */
  textsOf: TextsOf<Choice>;
  /**
   * The rows the list shows, from the choices the search left and the query it left them for: those choices, unless a
   * picker orders them or adds a row of its own (`repositoryPick`). Kept between renders.
   */
  arrange?: (matching: readonly Choice[], query: string) => readonly Choice[];
  rowOf: (choice: Choice) => PickRow;
  onPick: (choice: Choice) => void;
  /** What the rows are, for screen readers: "Servers", "Repositories". */
  rowsLabel: string;
  searchPlaceholder: string;
  /** Shown instead of the rows when the search leaves none. */
  empty: ReactNode;
  /** The choices are still being read: a spinner in the list. */
  loading?: boolean;
  /** Nothing to pick from (the list couldn't be read): the button is greyed. */
  disabled?: boolean;
  /** Fixed by what opened the dialog: a read-only field that never opens. */
  readOnly?: boolean;
  autoFocus?: boolean;
}

/**
 * A dialog's field to pick one of many by name (a server, a repository): a button shaped as the field, showing the
 * choice, that opens a list as wide as it with a search across its top, only the rows in view rendered. Typing on the
 * closed button opens it searching for what was typed (`searchTypedOn`, `searchAfterKey`); ↓ and ↑ open it as it
 * stands (`opensList`).
 */
export function ChoiceField<Choice>(props: ChoiceFieldProps<Choice>) {
  const { label, hint, error, picked, placeholder, choices, textsOf, arrange, rowOf, onPick, rowsLabel, searchPlaceholder, empty, loading, disabled, readOnly, autoFocus } = props;
  const id = useId();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  // Keys typed fast reach the button again before the list opens and takes the focus: each adds to the search.
  const opening = useRef(false);
  // Nothing is filtered while the list is closed.
  const { shown, shownQuery } = useListFilter(open ? choices : NO_CHOICES, textsOf, search);
  const rows = useMemo(() => (arrange ? arrange(shown, shownQuery) : shown), [arrange, shown, shownQuery]);
  const openChanged = (next: boolean): void => {
    setOpen(next);
    if (next) return;
    opening.current = false;
    setSearch('');
  };
  const pick = (choice: Choice): void => {
    openChanged(false);
    onPick(choice);
  };
  const button = (
    <PickButton
      id={id}
      fill
      picked={picked}
      placeholder={placeholder}
      readOnly={readOnly}
      disabled={disabled}
      autoFocus={autoFocus}
      // The label names the field; this says what's picked too, as a select reads both.
      aria-label={`${label ?? rowsLabel}: ${picked?.label ?? placeholder}`}
      onKeyDown={(event) => {
        if (open || readOnly) return;
        const typed = searchTypedOn(event);
        if (typed === undefined && !opensList(event)) return;
        event.preventDefault();
        if (typed !== undefined) {
          const continuing = opening.current;
          setSearch((current) => searchAfterKey(current, typed, continuing));
          opening.current = true;
        }
        setOpen(true);
      }}
    />
  );

  return (
    <FieldFrame id={id} label={label} hint={hint} error={error}>
      {readOnly ? (
        button
      ) : (
        <FilterPopover
          open={open}
          onOpenChange={openChanged}
          width="trigger"
          trigger={button}
          // The search takes the focus with its caret after what was typed on the button: the popover's own focus
          // would select that text, and the next key would replace it.
          onOpenAutoFocus={focusSearchAtEnd}
        >
          <PickList
            inPopover
            items={rows}
            itemKey={(choice) => rowOf(choice).key}
            search={search}
            shownQuery={shownQuery}
            onSearchChange={setSearch}
            placeholder={searchPlaceholder}
            label={rowsLabel}
            onPick={pick}
            rowHeight={PICK_ROW_HEIGHT}
            empty={empty}
            loading={loading}
            pickedIndex={rows.findIndex((choice) => rowOf(choice).picked)}
            renderItem={(choice) => <PickRowView row={rowOf(choice)} highlighted />}
          />
        </FilterPopover>
      )}
    </FieldFrame>
  );
}

/** Focuses the popover's search, its caret at the end, instead of the popover's own focus, which selects its text. */
function focusSearchAtEnd(event: Event): void {
  const search = event.target instanceof HTMLElement ? event.target.querySelector('input') : null;
  if (!search) return;
  event.preventDefault();
  search.focus();
  search.setSelectionRange(search.value.length, search.value.length);
}
