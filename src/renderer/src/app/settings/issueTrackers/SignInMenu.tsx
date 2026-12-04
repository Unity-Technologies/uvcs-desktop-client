import { ActionDropdownMenu } from '../../../ui/menu/ActionDropdownMenu';
import { askToSignOut } from './askToSignOut';
import type { SignInRow } from './connectFlow';
import { signInMenuEntries } from './signInMenuEntries';
import { MoreActionsButton } from '../../../ui/menu/MoreActionsButton';

/** A sign-in's ⋯ menu beside its Use (`signInMenuEntries`): signing out of it, asked first. */
export function SignInMenu({ row }: { row: SignInRow }) {
  const menu = signInMenuEntries(row, () => void askToSignOut(row));
  return (
    <ActionDropdownMenu entries={menu.entries}>
      <MoreActionsButton size="small" label={menu.label} />
    </ActionDropdownMenu>
  );
}
