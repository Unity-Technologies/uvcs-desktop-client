import { describe, expect, it } from 'vitest';
import { searchTypedOn } from './pickFieldKeys';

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
