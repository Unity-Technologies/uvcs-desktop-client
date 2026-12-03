import { PickFilter } from './PickFilter';
import { everywhereRow, placeRow, placeTrigger } from './pickFilterRows';
import { placesShown, placeTexts, type PlaceChoice, type WorkspacePlace } from './workspacePlaces';

interface PlaceFilterProps {
  choices: PlaceChoice[];
  /** Every workspace, as "Everywhere" counts them. */
  workspaceCount: number;
  /** The place picked, none for everywhere. */
  place: WorkspacePlace | null;
  onChange: (place: WorkspacePlace | null) => void;
}

/** All workspaces' filter by where their repositories live: an organization or server, or a Unity project in one. */
export function PlaceFilter({ choices, workspaceCount, place, onChange }: PlaceFilterProps) {
  return (
    <PickFilter
      trigger={placeTrigger(place, choices)}
      name="Place"
      rowsLabel="Places"
      all={everywhereRow(workspaceCount, place)}
      choices={choices}
      textsOf={placeTexts}
      shownOf={placesShown}
      rowOf={(choice) => placeRow(choice, place)}
      placeholder="Find an organization or project"
      empty="No matching places"
      onPick={(picked) => onChange(picked?.place ?? null)}
    />
  );
}
