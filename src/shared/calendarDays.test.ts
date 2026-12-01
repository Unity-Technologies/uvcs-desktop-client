import { describe, expect, it } from 'vitest';
import { addDays } from './calendarDays';

describe('addDays', () => {
  it('counts across months, years and leap days', () => {
    expect(addDays('2026-08-31', 1)).toBe('2026-09-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDays('2026-11-30', -7)).toBe('2026-11-23');
  });
});
