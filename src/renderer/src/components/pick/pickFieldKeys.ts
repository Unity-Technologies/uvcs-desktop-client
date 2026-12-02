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
