import * as RadixPopover from '@radix-ui/react-popover';
import type { CSSProperties, ReactNode } from 'react';
import { useInsideDialog } from './dialog/insideDialog';
import styles from './Popover.module.css';

const DEFAULT_WIDTH = 300;
/** A menu fit to its rows is never narrower than this, so short options don't make a sliver. */
const FIT_MIN_WIDTH = 200;
/** A field's list as wide as the field, never narrower than this, so a narrow field's long names still fit. */
const TRIGGER_MIN_WIDTH = 280;

interface PopoverProps {
  /** The control that opens it. */
  trigger: ReactNode;
  children: ReactNode;
  /** Pixels, `fit` for a menu as wide as its longest row (never narrower than 200), or `trigger` for a field's list as wide as the field (never narrower than 280). */
  width?: number | 'fit' | 'trigger';
  /** Which edge of the trigger it lines up with. */
  align?: 'start' | 'end';
  /** Controlled, for a popover that closes on a pick; left out, it opens and closes itself. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onEscapeKeyDown?: (event: KeyboardEvent) => void;
  /** Runs as it opens; prevent its default to focus something other than its first focusable element. */
  onOpenAutoFocus?: (event: Event) => void;
}

/**
 * A raised panel under its trigger, its content rendered only while open. Above dialogs, so one can open from them.
 * Opened from a dialog, it is modal itself, so its lists scroll with the wheel (`useInsideDialog`).
 * New popovers use it (a filter's, `FilterPopover`, too) rather than Radix's directly, so they look and behave alike.
 */
export function Popover({ trigger, children, width = DEFAULT_WIDTH, align = 'start', open, onOpenChange, onEscapeKeyDown, onOpenAutoFocus }: PopoverProps) {
  // A modal dialog takes the wheel from what is drawn outside it, as this content is; a popover modal itself scrolls.
  const modal = useInsideDialog();
  return (
    <RadixPopover.Root open={open} onOpenChange={onOpenChange} modal={modal}>
      <RadixPopover.Trigger asChild>{trigger}</RadixPopover.Trigger>
      <RadixPopover.Portal>
        <RadixPopover.Content
          className={styles.popover}
          style={widthStyle(width)}
          align={align}
          sideOffset={4}
          collisionPadding={8}
          onEscapeKeyDown={onEscapeKeyDown}
          onOpenAutoFocus={onOpenAutoFocus}
        >
          {children}
        </RadixPopover.Content>
      </RadixPopover.Portal>
    </RadixPopover.Root>
  );
}

function widthStyle(width: number | 'fit' | 'trigger'): CSSProperties {
  if (width === 'fit') return { width: 'max-content', minWidth: FIT_MIN_WIDTH };
  if (width === 'trigger') return { width: 'var(--radix-popover-trigger-width)', minWidth: TRIGGER_MIN_WIDTH };
  return { width };
}
