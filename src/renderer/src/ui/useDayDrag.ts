import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { clickDay, enterDay, IDLE_GESTURE, pressDay, releaseDay } from './dayDragGesture';

/** Picking by dragging across a calendar's days. */
export interface CalendarDrag {
  /** The day a drag pressed on `pressed` holds still. */
  anchorFor: (pressed: string) => string;
  onDrag: (anchor: string, day: string) => void;
}

export interface DayDrag {
  /** A button is down on a day: the calendar shows the grabbing cursor. */
  active: boolean;
  press: (event: PointerEvent<HTMLButtonElement>, day: string) => void;
  enter: (day: string) => void;
  /** Whether a click picks its day: not the one a drag ends with (`dayDragGesture`). */
  takesClick: () => boolean;
}

/** Wires `dayDragGesture` to the pointer: presses on days, the days it crosses, and its release anywhere. */
export function useDayDrag(drag: CalendarDrag | undefined): DayDrag {
  const gesture = useRef(IDLE_GESTURE);
  const [active, setActive] = useState(false);

  useEffect(() => {
    if (!active) return;
    const release = (): void => {
      gesture.current = releaseDay(gesture.current);
      setActive(false);
      // The click a drag ends with follows at once, and only when it ends where it started: any later one is real.
      setTimeout(() => (gesture.current = clickDay(gesture.current).gesture));
    };
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    return () => {
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', release);
    };
  }, [active]);

  return {
    active,
    press: (event, day) => {
      if (!drag || event.button !== 0) return;
      // Keeps the press from selecting text or dragging the button as an image; the click still follows. A touch
      // captures the pointer to the day it pressed, so released, the days it crosses see it.
      event.preventDefault();
      event.currentTarget.releasePointerCapture(event.pointerId);
      gesture.current = pressDay(drag.anchorFor(day));
      setActive(true);
    },
    enter: (day) => {
      const { gesture: next, drag: dragged } = enterDay(gesture.current, day);
      gesture.current = next;
      if (drag && dragged) drag.onDrag(dragged.anchor, dragged.day);
    },
    takesClick: () => {
      const { picks, gesture: next } = clickDay(gesture.current);
      gesture.current = next;
      return picks;
    },
  };
}
