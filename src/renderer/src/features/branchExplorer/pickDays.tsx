import { useState } from 'react';
import { dateBoundsOf, pickedDaysOf, type DateRange, type PickedDays, type PickedDaysKind } from '../../lib/dateRange';
import { localDay } from '../../lib/sincePresets';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/dialog/Dialog';
import { askDialog } from '../../ui/dialog/dialogStore';
import { TextField } from '../../ui/TextField';

const TITLES: Record<PickedDaysKind, string> = { since: 'Show history since a date', between: 'Show history between dates' };

/** Asks for the days the history shows, starting from those `current` shows. Resolves to `undefined` if cancelled. */
export function pickDays(kind: PickedDaysKind, current: DateRange): Promise<PickedDays | undefined> {
  return askDialog<PickedDays>((finish) => <PickDaysDialog kind={kind} current={current} finish={finish} />);
}

function PickDaysDialog({ kind, current, finish }: { kind: PickedDaysKind; current: DateRange; finish: (days: PickedDays | undefined) => void }) {
  const today = localDay(new Date());
  const bounds = dateBoundsOf(current);
  const [from, setFrom] = useState(bounds.sinceDate ?? '');
  const [to, setTo] = useState(bounds.untilDate ?? today);
  const { days, error } = pickedDaysOf(kind, from, to, today);

  return (
    <Dialog
      title={TITLES[kind]}
      width={360}
      onClose={() => finish(undefined)}
      onSubmit={() => days && finish(days)}
      footer={
        <>
          <Button onClick={() => finish(undefined)}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={!days}>
            Show
          </Button>
        </>
      }
    >
      <TextField type="date" label="From" value={from} max={today} error={kind === 'since' ? error : undefined} onChange={(event) => setFrom(event.target.value)} autoFocus />
      {kind === 'between' && <TextField type="date" label="To" value={to} max={today} error={error} onChange={(event) => setTo(event.target.value)} />}
    </Dialog>
  );
}
