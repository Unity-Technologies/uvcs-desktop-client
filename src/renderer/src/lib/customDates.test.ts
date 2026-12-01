import { describe, expect, it } from 'vitest';
import {
  customDatesCalendar,
  customDatesDraftOf,
  customDatesFields,
  customDatesHint,
  customDatesLimits,
  customDatesMarks,
  customDays,
  dayFieldLabel,
  dragAnchor,
  dragTo,
  focusEnd,
  grabbableDays,
  pickDay,
  withMode,
  type CustomDatesDraft,
} from './customDates';

const today = '2026-11-30';
const empty: CustomDatesDraft = { mode: 'between', next: 'from', fromOnly: false, month: '2026-11' };
const finished: CustomDatesDraft = { ...empty, from: '2026-11-03', to: '2026-11-12' };

const clicks = (draft: CustomDatesDraft, ...days: string[]): CustomDatesDraft => days.reduce(pickDay, draft);

describe('customDatesDraftOf', () => {
  const now = new Date(2026, 10, 30, 15);

  it('opens on the days picked, on the first one’s month', () => {
    expect(customDatesDraftOf({ from: '2026-08-17', to: '2026-09-03' }, now)).toEqual({ mode: 'between', from: '2026-08-17', to: '2026-09-03', next: 'from', fromOnly: false, month: '2026-08' });
    expect(customDatesDraftOf({ from: '2026-08-17' }, now)).toEqual({ mode: 'since', from: '2026-08-17', to: undefined, next: 'from', fromOnly: false, month: '2026-08' });
  });

  it('opens since the first day of the preset shown, ready to apply or adjust', () => {
    expect(customDatesDraftOf('last3Months', now)).toEqual({ mode: 'since', from: '2026-08-31', next: 'from', fromOnly: false, month: '2026-08' });
    expect(customDatesDraftOf('lastWeek', now)).toMatchObject({ from: '2026-11-23', month: '2026-11' });
  });

  it('opens since a month ago over Any time, which has no first day', () => {
    expect(customDatesDraftOf('anyTime', now)).toMatchObject({ mode: 'since', from: '2026-10-31', month: '2026-10' });
  });
});

describe('withMode', () => {
  it('keeps the first day and, for Between dates, asks for the last', () => {
    const since: CustomDatesDraft = { ...empty, mode: 'since', from: '2026-11-03' };
    expect(withMode(since, 'between')).toMatchObject({ mode: 'between', from: '2026-11-03', to: undefined, next: 'to' });
    expect(withMode(finished, 'since')).toMatchObject({ mode: 'since', from: '2026-11-03', to: undefined, next: 'from' });
    expect(withMode({ ...empty, mode: 'since' }, 'between').next).toBe('from');
  });
});

describe('pickDay', () => {
  it('sets the one day of Since a date, every click', () => {
    expect(clicks({ ...empty, mode: 'since' }, '2026-11-03', '2026-10-01')).toEqual({ ...empty, mode: 'since', from: '2026-10-01' });
  });

  it('starts a range with the first click and ends it with the second', () => {
    const started = pickDay(empty, '2026-11-03');
    expect(started).toMatchObject({ from: '2026-11-03', to: undefined, next: 'to' });
    expect(pickDay(started, '2026-11-12')).toMatchObject({ from: '2026-11-03', to: '2026-11-12', next: 'from' });
  });

  it('ends a range on its first day, a range of one day', () => {
    expect(clicks(empty, '2026-11-03', '2026-11-03')).toMatchObject({ from: '2026-11-03', to: '2026-11-03' });
  });

  it('starts at the second click instead when it comes before the first day', () => {
    expect(clicks(empty, '2026-11-12', '2026-11-03')).toMatchObject({ from: '2026-11-03', to: undefined, next: 'to' });
  });

  it('starts a new range with a click on a finished one', () => {
    expect(pickDay(finished, '2026-11-20')).toMatchObject({ from: '2026-11-20', to: undefined, next: 'to' });
    expect(pickDay(finished, '2026-11-01')).toMatchObject({ from: '2026-11-01', to: undefined, next: 'to' });
  });
});

describe('focusEnd', () => {
  it('moves only the first day after a click on From, keeping the last', () => {
    const fromField = focusEnd(finished, 'from');
    expect(fromField).toMatchObject({ next: 'from', fromOnly: true });
    expect(pickDay(fromField, '2026-11-01')).toMatchObject({ from: '2026-11-01', to: '2026-11-12', fromOnly: false });
  });

  it('starts again when the new first day falls after the last', () => {
    expect(pickDay(focusEnd(finished, 'from'), '2026-11-20')).toMatchObject({ from: '2026-11-20', to: undefined, next: 'to' });
  });

  it('moves only the last day after a click on To', () => {
    expect(pickDay(focusEnd(finished, 'to'), '2026-11-25')).toMatchObject({ from: '2026-11-03', to: '2026-11-25', next: 'from' });
  });

  it('starts again from a day before the first, after a click on To', () => {
    expect(pickDay(focusEnd(finished, 'to'), '2026-11-01')).toMatchObject({ from: '2026-11-01', to: undefined, next: 'to' });
  });

  it('turns the calendar to that end’s month', () => {
    const across: CustomDatesDraft = { ...finished, from: '2026-08-17', month: '2026-11' };
    expect(focusEnd(across, 'from').month).toBe('2026-08');
    expect(focusEnd(empty, 'to').month).toBe('2026-11');
  });
});

describe('dragging', () => {
  it('draws a new range from the day it starts on, either way', () => {
    expect(dragAnchor(empty, '2026-11-05')).toBe('2026-11-05');
    expect(dragTo(empty, '2026-11-05', '2026-11-09')).toMatchObject({ from: '2026-11-05', to: '2026-11-09', next: 'from' });
    expect(dragTo(empty, '2026-11-05', '2026-11-02')).toMatchObject({ from: '2026-11-02', to: '2026-11-05' });
  });

  it('moves the end it starts on, holding the other', () => {
    expect(dragAnchor(finished, '2026-11-12')).toBe('2026-11-03');
    expect(dragAnchor(finished, '2026-11-03')).toBe('2026-11-12');
    expect(dragTo(finished, dragAnchor(finished, '2026-11-12'), '2026-11-20')).toMatchObject({ from: '2026-11-03', to: '2026-11-20' });
  });

  it('ends the range started by the first click when the second slips into a drag', () => {
    const started = pickDay(empty, '2026-11-03');
    expect(dragAnchor(started, '2026-11-09')).toBe('2026-11-03');
    expect(dragTo(started, dragAnchor(started, '2026-11-09'), '2026-11-10')).toMatchObject({ from: '2026-11-03', to: '2026-11-10' });
  });

  it('lets an end pass the other one, swapping them', () => {
    expect(dragTo(finished, dragAnchor(finished, '2026-11-12'), '2026-11-01')).toMatchObject({ from: '2026-11-01', to: '2026-11-03' });
  });

  it('grabs only the ends of a finished range', () => {
    expect(grabbableDays(finished)).toEqual(['2026-11-03', '2026-11-12']);
    expect(grabbableDays(pickDay(empty, '2026-11-03'))).toEqual([]);
    expect(grabbableDays({ ...finished, mode: 'since' })).toEqual([]);
  });
});

describe('customDatesFields', () => {
  it('shows Since alone for a day to today, never outlined', () => {
    expect(customDatesFields({ ...empty, mode: 'since' })).toEqual([{ end: 'from', label: 'Since', next: false }]);
  });

  it('shows From and To for a range, outlining the end the next click sets', () => {
    expect(customDatesFields(empty)).toEqual([
      { end: 'from', label: 'From', next: true },
      { end: 'to', label: 'To', next: false },
    ]);
    expect(customDatesFields(pickDay(empty, '2026-11-03')).map((field) => field.next)).toEqual([false, true]);
  });
});

describe('customDatesCalendar', () => {
  it('names the end it sets, starts the keyboard on that end’s day, and picks by dragging for a range', () => {
    expect(customDatesCalendar(finished)).toEqual({ label: 'From', keyboardDay: '2026-11-03', draggable: true });
    expect(customDatesCalendar(focusEnd(finished, 'to'))).toEqual({ label: 'To', keyboardDay: '2026-11-12', draggable: true });
    expect(customDatesCalendar(pickDay(empty, '2026-11-03'))).toEqual({ label: 'To', keyboardDay: '2026-11-03', draggable: true });
  });

  it('is Since, on its day, with no drag, for a day to today', () => {
    expect(customDatesCalendar({ ...empty, mode: 'since', from: '2026-11-03' })).toEqual({ label: 'Since', keyboardDay: '2026-11-03', draggable: false });
  });
});

describe('customDatesMarks', () => {
  it('marks Since a date’s day alone, with no band', () => {
    expect(customDatesMarks({ ...empty, mode: 'since', from: '2026-11-03' }, '2026-11-20')).toEqual({ picked: ['2026-11-03'] });
  });

  it('runs the band to the day under the pointer while the last day is awaited, drawn as its end', () => {
    const started = pickDay(empty, '2026-11-03');
    expect(customDatesMarks(started, '2026-11-09')).toEqual({ picked: ['2026-11-03', '2026-11-09'], range: { from: '2026-11-03', to: '2026-11-09' } });
    expect(customDatesMarks(started, '2026-11-03')).toEqual({ picked: ['2026-11-03'], range: { from: '2026-11-03', to: '2026-11-03' } });
    expect(customDatesMarks(started, '2026-11-01')).toEqual({ picked: ['2026-11-03'] });
    expect(customDatesMarks(started)).toEqual({ picked: ['2026-11-03'] });
  });

  it('marks both ends of a finished range, following the pointer only while its last day is being changed', () => {
    expect(customDatesMarks(focusEnd(finished, 'to'), '2026-11-20')).toEqual({ picked: ['2026-11-03', '2026-11-20'], range: { from: '2026-11-03', to: '2026-11-20' } });
    expect(customDatesMarks(finished, '2026-11-20')).toEqual({ picked: ['2026-11-03', '2026-11-12'], range: { from: '2026-11-03', to: '2026-11-12' } });
  });

  it('marks nothing before a day is picked', () => {
    expect(customDatesMarks(empty, '2026-11-09')).toEqual({ picked: [] });
  });
});

describe('what Show applies', () => {
  it('lets no day after today be picked', () => {
    expect(customDatesLimits(today)).toEqual({ max: today });
  });

  it('applies the days once they are all picked', () => {
    expect(customDays(finished)).toEqual({ from: '2026-11-03', to: '2026-11-12' });
    expect(customDays({ ...empty, mode: 'since', from: '2026-11-03' })).toEqual({ from: '2026-11-03' });
    expect(customDays(pickDay(empty, '2026-11-03'))).toBeUndefined();
    expect(customDays(empty)).toBeUndefined();
  });
});

describe('customDatesHint', () => {
  it('says what the next click does at each step of a range', () => {
    expect(customDatesHint(empty)).toBe('Click the first day, or drag across days.');
    expect(customDatesHint(pickDay(empty, '2026-11-03'))).toBe('Now click the last day.');
    expect(customDatesHint(finished)).toBe('Click to start again, or drag an end.');
    expect(customDatesHint(focusEnd(finished, 'from'))).toBe('Click the new first day.');
    expect(customDatesHint(focusEnd(finished, 'to'))).toBe('Click the new last day.');
  });

  it('says what a click does for Since a date', () => {
    expect(customDatesHint({ ...empty, mode: 'since' })).toBe('Click the first day to show.');
    expect(customDatesHint({ ...empty, mode: 'since', from: '2026-11-03' })).toBe('Click another day to change it.');
  });
});

describe('dayFieldLabel', () => {
  it('names a field’s day with its year, the first of a month as that day whatever the time zone', () => {
    expect(dayFieldLabel('2026-11-03', 'en-US')).toBe('Nov 3, 2026');
    expect(dayFieldLabel('2026-03-01', 'en-US')).toBe('Mar 1, 2026');
  });
});
