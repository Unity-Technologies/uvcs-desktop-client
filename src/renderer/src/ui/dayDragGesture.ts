/**
 * A press on a calendar's day, followed as the pointer crosses other days: a press that reaches another day is a drag,
 * a press that stays is a click. Every function returns the next gesture.
 */
export interface DayDragGesture {
  /** The day the drag holds still, while the button is down. */
  anchor?: string;
  /** The pointer reached another day since the press. */
  moved: boolean;
  /** The release ended a drag: the click that may follow was already picked by dragging. */
  swallowClick: boolean;
}

export const IDLE_GESTURE: DayDragGesture = { moved: false, swallowClick: false };

export function pressDay(anchor: string): DayDragGesture {
  return { anchor, moved: false, swallowClick: false };
}

/** The pointer reached `day`: while pressed, a drag from the anchor to it. */
export function enterDay(gesture: DayDragGesture, day: string): { gesture: DayDragGesture; drag?: { anchor: string; day: string } } {
  if (gesture.anchor === undefined) return { gesture };
  return { gesture: { ...gesture, moved: true }, drag: { anchor: gesture.anchor, day } };
}

export function releaseDay(gesture: DayDragGesture): DayDragGesture {
  return { moved: false, swallowClick: gesture.anchor !== undefined && gesture.moved };
}

/** Whether a click picks its day, and the gesture after it: a click after a drag is swallowed once. */
export function clickDay(gesture: DayDragGesture): { picks: boolean; gesture: DayDragGesture } {
  return { picks: !gesture.swallowClick, gesture: { ...gesture, swallowClick: false } };
}
