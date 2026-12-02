import { describe, expect, it } from 'vitest';
import { opensList, searchAfterKey, searchTypedOn } from './pickFieldKeys';

const typed = (key: string, modifiers: Partial<{ metaKey: boolean; ctrlKey: boolean; altKey: boolean }> = {}) =>
  searchTypedOn({ key, metaKey: false, ctrlKey: false, altKey: false, ...modifiers });

describe('searchTypedOn', () => {
  it('starts a search with a character typed', () => {
    expect(typed('g')).toBe('g');
    expect(typed('G')).toBe('G');
    expect(typed('7')).toBe('7');
  });

  it('starts one with a character beyond the basic plane, which is two code units long', () => {
    expect(typed('😀')).toBe('😀');
    expect(typed('ñ')).toBe('ñ');
  });

  it('leaves named keys and a space to the button', () => {
    expect(typed('ArrowDown')).toBeUndefined();
    expect(typed('Enter')).toBeUndefined();
    expect(typed('Tab')).toBeUndefined();
    expect(typed('Dead')).toBeUndefined();
    expect(typed(' ')).toBeUndefined();
  });

  it('leaves shortcuts alone', () => {
    expect(typed('a', { metaKey: true })).toBeUndefined();
    expect(typed('a', { ctrlKey: true })).toBeUndefined();
    expect(typed('a', { altKey: true })).toBeUndefined();
  });
});

describe('opensList', () => {
  const key = (name: string, modifiers: Partial<{ metaKey: boolean; ctrlKey: boolean; altKey: boolean }> = {}) =>
    opensList({ key: name, metaKey: false, ctrlKey: false, altKey: false, ...modifiers });

  it('opens on ↓ and ↑, as a native select does', () => {
    expect(key('ArrowDown')).toBe(true);
    expect(key('ArrowUp')).toBe(true);
  });

  it('leaves other keys and shortcuts alone', () => {
    expect(key('ArrowLeft')).toBe(false);
    expect(key('a')).toBe(false);
    expect(key('ArrowDown', { altKey: true })).toBe(false);
  });
});

describe('searchAfterKey', () => {
  it('starts over with the first key typed on the closed button', () => {
    expect(searchAfterKey('old', 'g', false)).toBe('g');
  });

  it('adds each key typed before the list opens', () => {
    expect(searchAfterKey('g', 'a', true)).toBe('ga');
  });
});
