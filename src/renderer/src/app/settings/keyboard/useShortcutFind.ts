import { useMemo, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import type { ShortcutArea } from '@shared/shortcuts/shortcutRegistry';
import { useListFilter } from '../../../lib/listFilter/useListFilter';
import { isMac } from '../../../lib/platform';
import { formatShortcut } from '../../../lib/shortcuts';
import { byArea, findKey, shortcutFilterTexts, shortcutFindRequest, type KeyboardFilter, type ListedShortcut, type ShortcutRow } from './keyboardRows';

/** Finding shortcuts by the words of their names, or by pressing their keys (Find by keys): the state and its keys. */
export interface ShortcutFind {
  /** The same object while the find stays the same: the shortcuts are found again only when it changes. */
  filter: KeyboardFilter;
  findByKeys: boolean;
  /** What the field shows: the words, or the keys pressed as the screen writes them. */
  fieldValue: string;
  /** The field's placeholder, which is also its name. */
  placeholder: string;
  fieldRef: RefObject<HTMLInputElement | null>;
  /** The field's text changed: new words, or, while finding by keys, the keys cleared. */
  onFieldChange: (value: string) => void;
  toggleFindByKeys: () => void;
  onFieldKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
}

/** Settings ▸ Keyboard's find and the shortcuts sheet's: the same words, keys and Esc (`findKey`). */
export function useShortcutFind(): ShortcutFind {
  const [text, setText] = useState('');
  const [findByKeys, setFindByKeys] = useState(false);
  const [keyFound, setKeyFound] = useState<string | null>(null);
  const fieldRef = useRef<HTMLInputElement>(null);
  const filter = useMemo<KeyboardFilter>(() => (findByKeys ? { by: 'key', key: keyFound } : { by: 'words', text }), [findByKeys, keyFound, text]);

  const onFieldKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (!findByKeys) return;
    const pressed = findKey(event.nativeEvent, keyFound, isMac);
    if (pressed.action === 'leave') return;
    event.preventDefault();
    if (pressed.action === 'record') setKeyFound(pressed.key);
    else if (pressed.action === 'clear') setKeyFound(null);
    else if (pressed.action === 'findByName') setFindByKeys(false);
  };

  return {
    filter,
    findByKeys,
    fieldValue: findByKeys ? (keyFound ? formatShortcut(keyFound).join('') : '') : text,
    placeholder: findByKeys ? 'Press keys to find them' : 'Find a shortcut',
    fieldRef,
    onFieldChange: (value) => (findByKeys ? setKeyFound(null) : setText(value)),
    toggleFindByKeys: () => {
      setFindByKeys(!findByKeys);
      setKeyFound(null);
      fieldRef.current?.focus();
    },
    onFieldKeyDown,
  };
}

/** The shortcuts the find keeps, by area, and the words to mark in them: none while finding by keys. */
export interface FoundShortcuts<R extends ShortcutRow> {
  areas: [ShortcutArea, R[]][];
  highlight: string;
}

/** The shortcuts of `listed` the find keeps (`shortcutFindRequest`), found as every list is (`useListFilter`). */
export function useFoundShortcuts<R extends ShortcutRow>(listed: readonly ListedShortcut<R>[], filter: KeyboardFilter): FoundShortcuts<R> {
  const { query, alsoMatches } = useMemo(() => shortcutFindRequest(filter), [filter]);
  const { shown, shownQuery } = useListFilter<ListedShortcut<R>>(listed, shortcutTextsOnThisOS, query, alsoMatches);
  const areas = useMemo(() => byArea(shown), [shown]);
  return { areas, highlight: shownQuery };
}

const shortcutTextsOnThisOS = (shortcut: ListedShortcut<ShortcutRow>): string[] => shortcutFilterTexts(shortcut, isMac);
