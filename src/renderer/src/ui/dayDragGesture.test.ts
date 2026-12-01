import { describe, expect, it } from 'vitest';
import { clickDay, enterDay, IDLE_GESTURE, pressDay, releaseDay } from './dayDragGesture';

describe('dayDragGesture', () => {
  it('lets a press that stays on its day pick it with the click', () => {
    expect(clickDay(releaseDay(pressDay('2026-11-03'))).picks).toBe(true);
  });

  it('drags from the anchor to each day the pointer reaches while pressed', () => {
    const entered = enterDay(pressDay('2026-11-03'), '2026-11-04');
    expect(entered.drag).toEqual({ anchor: '2026-11-03', day: '2026-11-04' });
    expect(enterDay(entered.gesture, '2026-11-09').drag).toEqual({ anchor: '2026-11-03', day: '2026-11-09' });
  });

  it('swallows the one click a drag ends with, then picks again', () => {
    const released = releaseDay(enterDay(pressDay('2026-11-03'), '2026-11-09').gesture);
    const swallowed = clickDay(released);
    expect(swallowed.picks).toBe(false);
    expect(clickDay(swallowed.gesture).picks).toBe(true);
  });

  it('forgets a swallowed click at the next press, so a drag that ended off the days never eats a real click', () => {
    releaseDay(enterDay(pressDay('2026-11-03'), '2026-11-09').gesture);
    expect(clickDay(releaseDay(pressDay('2026-11-12'))).picks).toBe(true);
  });

  it('does nothing as the pointer crosses days with no button down', () => {
    expect(enterDay(IDLE_GESTURE, '2026-11-04')).toEqual({ gesture: IDLE_GESTURE });
    expect(clickDay(releaseDay(IDLE_GESTURE)).picks).toBe(true);
  });
});
