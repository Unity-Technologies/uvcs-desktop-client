import { describe, expect, it } from 'vitest';
import { historyRead } from './historyRead';

const now = new Date(2026, 8, 25);

describe('historyRead', () => {
  it('asks for the history since the first day of the range, hidden branches only when shown', () => {
    expect(historyRead('lastWeek', false, now).query).toEqual({ sinceDate: '2026-09-18', includeHidden: false });
    expect(historyRead('lastMonth', true, now).query).toEqual({ sinceDate: '2026-08-26', includeHidden: true });
  });

  it('asks for the picked days, through the last one', () => {
    expect(historyRead({ from: '2026-08-17', to: '2026-09-03' }, false, now).query).toEqual({ sinceDate: '2026-08-17', untilDate: '2026-09-03', includeHidden: false });
    expect(historyRead({ from: '2026-08-17' }, false, now)).toEqual({ query: { sinceDate: '2026-08-17', includeHidden: false }, rereadOnFocus: true });
  });

  it('re-reads a date range when the window comes back, never all history', () => {
    expect(historyRead('lastMonth', false, now).rereadOnFocus).toBe(true);
    expect(historyRead('anyTime', false, now)).toEqual({ query: { sinceDate: undefined, includeHidden: false }, rereadOnFocus: false });
  });

  it('re-reads picked days only while they reach today: days that ended do not change', () => {
    expect(historyRead({ from: '2026-08-17', to: '2026-09-24' }, false, now).rereadOnFocus).toBe(false);
    expect(historyRead({ from: '2026-08-17', to: '2026-09-25' }, false, now).rereadOnFocus).toBe(true);
  });

  it('asks the same for the same range read on the same day, so the history is shared', () => {
    expect(historyRead('lastMonth', false, new Date(2026, 8, 25, 9)).query).toEqual(historyRead('lastMonth', false, new Date(2026, 8, 25, 18)).query);
  });
});
