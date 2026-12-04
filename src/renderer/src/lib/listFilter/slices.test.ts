import { describe, expect, it } from 'vitest';
import { stopAfter } from './slices';

describe('stopAfter', () => {
  it('says stop once the budget has gone by, reading the clock only every few rows', () => {
    let time = 100;
    let reads = 0;
    const now = () => (reads++, time);
    const shouldStop = stopAfter(8, now);
    time = 108;
    const answers = Array.from({ length: 64 }, () => shouldStop());
    expect(answers.indexOf(true)).toBe(63);
    // One read for the deadline, one for the 64th row.
    expect(reads).toBe(2);
  });

  it('lets the rows go on while the budget lasts', () => {
    let time = 0;
    const shouldStop = stopAfter(8, () => time);
    time = 7;
    expect(Array.from({ length: 640 }, () => shouldStop()).some(Boolean)).toBe(false);
  });
});
