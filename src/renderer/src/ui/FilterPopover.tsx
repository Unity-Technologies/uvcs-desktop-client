import type { ReactNode } from 'react';
import { Popover } from './Popover';

interface FilterPopoverProps {
  /** The filter's chip; it opens the popover. */
  trigger: ReactNode;
  children: ReactNode;
  /** Pixels, or `trigger`: as wide as the field that opens it (`Popover`). */
  width?: number | 'trigger';
  /** Which edge of the trigger it lines up with. */
  align?: 'start' | 'end';
  /** Controlled, for a popover that closes on a pick (the Changesets' branch); left out, it opens and closes itself. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Runs as it opens (`Popover`'s). */
  onOpenAutoFocus?: (event: Event) => void;
}

/**
 * The popover of a filter or a dialog's field that picks from many (branches, people, repositories): under its chip
 * or field, its content rendered only while open. Esc first empties the search typed in it, then closes it.
 */
export function FilterPopover({ trigger, children, width = 300, align, open, onOpenChange, onOpenAutoFocus }: FilterPopoverProps) {
  return (
    <Popover
      trigger={trigger}
      width={width}
      align={align}
      open={open}
      onOpenChange={onOpenChange}
      onOpenAutoFocus={onOpenAutoFocus}
      onEscapeKeyDown={(event) => {
        // The field clears itself on Esc; only an empty one lets the popover close.
        if (event.target instanceof HTMLInputElement && event.target.value) event.preventDefault();
      }}
    >
      {children}
    </Popover>
  );
}
