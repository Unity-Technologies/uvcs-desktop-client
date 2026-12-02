/** The keys a picker's button got, as the browser reports them. */
export interface PickFieldKey {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
}

/**
 * What typing on a picker's closed button starts searching for: a character typed with no shortcut modifier opens the
 * list with that search, as a native select jumps to what's typed; anything else (arrows, Tab, Enter, shortcuts) none.
 */
export function searchTypedOn({ key, metaKey, ctrlKey, altKey }: PickFieldKey): string | undefined {
  if (metaKey || ctrlKey || altKey) return undefined;
  // Named keys (`ArrowDown`, `Enter`, `Dead`) are longer than one character; a space opens it as a click does.
  return [...key].length === 1 && key !== ' ' ? key : undefined;
}

/** Whether a key opens a picker's closed list as it stands, as ↓ and ↑ open a native select's. */
export function opensList({ key, metaKey, ctrlKey, altKey }: PickFieldKey): boolean {
  return !metaKey && !ctrlKey && !altKey && (key === 'ArrowDown' || key === 'ArrowUp');
}

/**
 * The search after a character typed on the closed button: it starts over with the first key, and each key typed
 * before the list opens and takes the focus adds to it, so a name typed fast keeps every letter.
 */
export function searchAfterKey(current: string, typed: string, opening: boolean): string {
  return opening ? current + typed : typed;
}
