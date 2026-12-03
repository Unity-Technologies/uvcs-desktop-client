import { MoreHorizontal } from 'lucide-react';
import { forwardRef, type ComponentProps } from 'react';
import { IconButton } from '../IconButton';

type MoreActionsButtonProps = Omit<ComponentProps<typeof IconButton>, 'icon' | 'label'> & {
  /** What it holds the actions of, when "More actions" doesn't say ("Comment actions"). */
  label?: string;
};

/**
 * The "…" of a card or a header (a details panel's, a page's, a comment's): always shown, beside the buttons it
 * holds more of. A row of a list has `RowActionsButton` instead (docs/architecture/lists.md "Row actions").
 */
export const MoreActionsButton = forwardRef<HTMLButtonElement, MoreActionsButtonProps>(function MoreActionsButton({ label = 'More actions', ...rest }, ref) {
  return <IconButton ref={ref} icon={<MoreHorizontal size={15} />} label={label} {...rest} />;
});
