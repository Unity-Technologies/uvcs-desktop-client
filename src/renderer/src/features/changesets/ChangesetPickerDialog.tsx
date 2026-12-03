import { CommentLine } from '../../components/comments/CommentLine';
import type { Changeset } from '@shared/domain/changeset';
import type { Place } from '@shared/domain/place';
import type { QueryFilter } from '@shared/domain/query';
import { useQuery } from '@tanstack/react-query';
import { GitCommitVertical } from 'lucide-react';
import { useMemo, useState } from 'react';
import { usePlace } from '../../app/workspace/useWorkspace';
import { branchLabel } from '../../lib/branchLabels';
import { typedChangesetNumber } from '../../lib/changesetNumber';
import { useListFilter } from '../../lib/listFilter/useListFilter';
import { Dialog } from '../../ui/dialog/Dialog';
import { askDialog } from '../../ui/dialog/dialogStore';
import { Highlight } from '../../ui/Highlight';
import { PickList } from '../../ui/PickList';
import { changesetChoices, changesetChoicesEmptyText, changesetRowTexts, type ChangesetChoice } from './changesetFilters';
import { RECENT_CHANGESETS, recentChangesetsQuery } from './recentChangesets';
import { changesetsQuery } from './useChangesets';
import styles from './ChangesetPickerDialog.module.css';

const NO_CHANGESETS: readonly Changeset[] = [];

interface PickChangesetOptions {
  title: string;
  /** The changeset not to offer: the one being compared. */
  exclude?: number;
  /** Another place's changesets than the window's, e.g. an xlinked repository's (`repositoryPlace`). */
  place?: Place;
  /** The changesets listed, in place of the newest: those this filter reads (a branch's, `changesetsQuery`). */
  among?: QueryFilter;
}

/**
 * Asks the user to choose a changeset: one of the newest (the palette's list, `recentChangesetsQuery`) or of `among`,
 * the first ready for Enter, or any other by its number. Resolves to its number, or undefined if dismissed.
 */
export async function pickChangeset(options: PickChangesetOptions): Promise<number | undefined> {
  return (await askDialog<ChangesetChoice>((finish) => <ChangesetPickerDialog {...options} finish={finish} />))?.id;
}

function ChangesetPickerDialog({ title, exclude, place, among, finish }: PickChangesetOptions & { finish: (choice: ChangesetChoice | undefined) => void }) {
  const windowPlace = usePlace();
  const listedPlace = place ?? windowPlace;
  const { data: recent, error } = useQuery(among ? changesetsQuery(listedPlace, among) : recentChangesetsQuery(listedPlace));
  const [search, setSearch] = useState('');
  // A filter's changesets aren't the newest: they rule out no number typed.
  const readLimit = among ? undefined : RECENT_CHANGESETS;
  const { shown, shownQuery } = useListFilter(recent ?? NO_CHANGESETS, changesetRowTexts, search);
  const choices = useMemo(() => changesetChoices(shown, recent, readLimit, exclude, shownQuery), [shown, recent, readLimit, exclude, shownQuery]);
  // A number typed is picked without the list: only an empty or text search waits for it.
  const waiting = !recent && !error && typedChangesetNumber(search) === undefined;

  return (
    <Dialog title={title} width={560} onClose={() => finish(undefined)}>
      <PickList
        items={choices}
        itemKey={(choice) => String(choice.id)}
        search={search}
        shownQuery={shownQuery}
        onSearchChange={setSearch}
        placeholder="Find a changeset or type its number"
        label="Changesets"
        onPick={finish}
        isDisabled={(choice) => choice.missing === true}
        loading={waiting}
        rowHeight={30}
        empty={changesetChoicesEmptyText(error, among ? 'some' : 'newest')}
        renderItem={({ id, changeset, missing }) => (
          <>
            <GitCommitVertical size={13} className={styles.icon} />
            <span className={styles.number}>
              <Highlight text={String(id)} />
            </span>
            <span className={styles.comment}>{changeset ? <ChangesetComment comment={changeset.comment} /> : <span className={styles.muted}>{missing ? `No changeset ${id}` : `Changeset ${id}`}</span>}</span>
            {changeset && (
              <span className={styles.branch}>
                <Highlight text={branchLabel(changeset.branch)} />
              </span>
            )}
          </>
        )}
      />
    </Dialog>
  );
}

function ChangesetComment({ comment }: { comment: string }) {
  return <CommentLine comment={comment} interactive={false} placeholder={<span className={styles.muted}>No comment</span>} />;
}
