import type { Place } from '@shared/domain/place';
import { Tag } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Label } from '@shared/domain/label';
import { Dialog } from '../../ui/dialog/Dialog';
import { askDialog } from '../../ui/dialog/dialogStore';
import { Highlight } from '../../ui/Highlight';
import { PickList } from '../../ui/PickList';
import { useListFilter } from '../../lib/listFilter/useListFilter';
import { labelChoices, labelChoiceTexts } from './labelFilters';
import { useLabels } from './useLabels';
import styles from './LabelPickerDialog.module.css';

interface PickLabelOptions {
  title: string;
  /** A label not to offer, e.g. the one being compared. */
  exclude?: string;
  /** Another place's labels than the window's, e.g. an xlinked repository's (`repositoryPlace`). */
  place?: Place;
}

const NO_LABELS: readonly Label[] = [];

/** Asks the user to choose a label. Resolves to it, or undefined if dismissed. */
export function pickLabel(options: PickLabelOptions): Promise<Label | undefined> {
  return askDialog<Label>((finish) => <LabelPickerDialog {...options} finish={finish} />);
}

function LabelPickerDialog({ title, exclude, place, finish }: PickLabelOptions & { finish: (label: Label | undefined) => void }) {
  const { data: labels, error } = useLabels({}, place);
  const [search, setSearch] = useState('');
  const { shown, shownQuery } = useListFilter(labels ?? NO_LABELS, labelChoiceTexts, search);
  const choices = useMemo(() => labelChoices(shown, exclude), [shown, exclude]);

  return (
    <Dialog title={title} width={460} onClose={() => finish(undefined)}>
      <PickList
        items={choices}
        itemKey={(label) => String(label.id)}
        search={search}
        shownQuery={shownQuery}
        onSearchChange={setSearch}
        placeholder="Find a label"
        label="Labels"
        onPick={finish}
        loading={!labels && !error}
        rowHeight={30}
        empty={error ? `Couldn't read the labels: ${error.message}` : 'No labels found.'}
        renderItem={(label) => (
          <>
            <Tag size={13} className={styles.icon} />
            <span className={styles.name}>
              <Highlight text={label.name} />
            </span>
            <span className={styles.changeset}>cs:{label.changeset}</span>
          </>
        )}
      />
    </Dialog>
  );
}
