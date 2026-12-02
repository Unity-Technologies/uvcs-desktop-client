import { describe, expect, it } from 'vitest';
import { TIP_CHARS_PER_ROW, TIP_MAX_ROWS, trimTipText } from './tipText';

const words = (count: number): string => Array.from({ length: count }, (_, index) => `word${index}`).join(' ');

describe('trimTipText', () => {
  it('keeps a text that fits as it is', () => {
    expect(trimTipText('Refresh')).toBe('Refresh');
    expect(trimTipText('')).toBe('');
    const maxLines = Array.from({ length: TIP_MAX_ROWS }, (_, index) => `Line ${index}`).join('\n');
    expect(trimTipText(maxLines)).toBe(maxLines);
  });

  it('keeps a text that fits but for line ends at its end as it is, with no "…"', () => {
    const maxLines = Array.from({ length: TIP_MAX_ROWS }, (_, index) => `Line ${index}`).join('\n');
    expect(trimTipText(`${maxLines}\n`)).toBe(`${maxLines}\n`);
    expect(trimTipText(`${maxLines}\r\n\r\n\n`)).toBe(`${maxLines}\r\n\r\n\n`);
  });

  it('never splits an emoji when it cuts a word longer than the room left', () => {
    const room = TIP_MAX_ROWS * TIP_CHARS_PER_ROW;
    const trimmed = trimTipText(`${'x'.repeat(room - 1)}${'😀'.repeat(10)}`);
    expect(trimmed).toBe(`${'x'.repeat(room - 1)}…`);
  });

  it('keeps the first lines of a comment with too many and ends the last one in "…"', () => {
    const lines = Array.from({ length: TIP_MAX_ROWS + 5 }, (_, index) => `Line ${index}`);
    expect(trimTipText(lines.join('\n'))).toBe(`${lines.slice(0, TIP_MAX_ROWS).join('\n')}…`);
  });

  it('counts a long line by the rows it wraps to, and cuts it between words', () => {
    const paragraph = words(TIP_MAX_ROWS * TIP_CHARS_PER_ROW);
    const trimmed = trimTipText(paragraph);
    expect(trimmed.endsWith('…')).toBe(true);
    expect(trimmed.length).toBeLessThanOrEqual(TIP_MAX_ROWS * TIP_CHARS_PER_ROW + 1);
    expect(paragraph.startsWith(trimmed.slice(0, -1))).toBe(true);
    expect(paragraph[trimmed.length - 1]).toBe(' ');
  });

  it('fills the rows left after the first lines with the start of the next one', () => {
    const head = Array.from({ length: TIP_MAX_ROWS - 1 }, (_, index) => `Line ${index}`);
    const trimmed = trimTipText([...head, words(200)].join('\n'));
    const lines = trimmed.split('\n');
    expect(lines.slice(0, -1)).toEqual(head);
    expect(lines.at(-1)).toMatch(/^word0 word1 .*…$/);
    expect(lines.at(-1)!.length).toBeLessThanOrEqual(TIP_CHARS_PER_ROW + 1);
  });

  it('cuts a word longer than the room left where the room ends', () => {
    const trimmed = trimTipText('x'.repeat(TIP_MAX_ROWS * TIP_CHARS_PER_ROW * 2));
    expect(trimmed).toBe(`${'x'.repeat(TIP_MAX_ROWS * TIP_CHARS_PER_ROW)}…`);
  });

  it('reads Windows line ends as line ends', () => {
    const lines = Array.from({ length: TIP_MAX_ROWS + 1 }, (_, index) => `Line ${index}`);
    expect(trimTipText(lines.join('\r\n'))).toBe(`${lines.slice(0, TIP_MAX_ROWS).join('\n')}…`);
  });

  it('drops the punctuation and blank lines the cut leaves before "…"', () => {
    const lines = ['Status:', ...Array.from({ length: TIP_MAX_ROWS - 2 }, (_, index) => `Line ${index},`), '', 'Verified:', 'More'];
    expect(trimTipText(lines.join('\n'))).toBe(`${lines.slice(0, TIP_MAX_ROWS - 1).join('\n').slice(0, -1)}…`);
  });
});
