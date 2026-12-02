import type { CheckState } from '../../ui/Checkbox';
import { isFolderRead, isLoadedFolder, toggled, toggledFrom, type DownloadTree, type DownloadedChoices } from './downloadSelection';
import { revealedDownload } from './downloadTree';

/**
 * What the user did in a folder chooser (`DownloadPicker`): the folders open, the row selected and what's ticked. One
 * value, so a dialog keeps all of it together, the New workspace dialog across its pages, and the search changes none
 * of it but what the user ticks or shows.
 */
export interface DownloadPicks {
  expanded: ReadonlySet<string>;
  selected: string;
  choices: DownloadedChoices;
}

/** The picks with nothing done yet, or opened on an item (Files' menu): the folders above it open and it selected. */
export function initialPicks(path = ''): DownloadPicks {
  const revealed = revealedDownload(path, new Set());
  return { expanded: revealed.expanded, selected: revealed.selected, choices: new Map() };
}

/** A folder opened, or closed. */
export function withExpandToggled<T extends DownloadPicks>(picks: T, path: string): T {
  const expanded = new Set(picks.expanded);
  if (!expanded.delete(path)) expanded.add(path);
  return { ...picks, expanded };
}

/** An item ticked or unticked in the tree (`toggled`). */
export function withCheckToggled<T extends DownloadPicks>(picks: T, path: string, tree: DownloadTree): T {
  return { ...picks, choices: toggled(path, tree, picks.choices) };
}

/**
 * A row of the tree a search shows ticked or unticked, from the checkbox it shows (`shown`), which knows what the whole
 * tree hasn't read: a folder shown mixed is ticked whole, as in the whole tree (`toggledFrom`). The folders above it
 * open too, so they're read and the rules can reach it (`choicesAwaitReads`), and the whole tree shows it once the
 * search is cleared; so does a folder the workspace holds part of, whose items the rules complete one by one, as `cm`
 * won't download a folder it holds anything of (`downloadRules`). The row selected stays.
 */
export function withFoundToggled<T extends DownloadPicks>(picks: T, path: string, shown: CheckState, tree: DownloadTree): T {
  const expanded = revealedDownload(path, picks.expanded).expanded;
  if (isLoadedFolder(path, tree) && !isFolderRead(path, tree)) expanded.add(path);
  return { ...picks, choices: toggledFrom(path, shown, picks.choices), expanded };
}


/** A search's result shown in the tree: the folders above it open, it selected, what's ticked kept. */
export function withRevealed<T extends DownloadPicks>(picks: T, path: string): T {
  const revealed = revealedDownload(path, picks.expanded);
  return { ...picks, expanded: revealed.expanded, selected: revealed.selected };
}
