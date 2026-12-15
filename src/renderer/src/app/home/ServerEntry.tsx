import type { ReactNode } from 'react';
import { isFavoriteServer } from '@shared/domain/favoriteOrganizations';
import { ActionContextMenu } from '../../ui/menu/ActionContextMenu';
import { useInRail } from '../../ui/nav/SidebarNav';
import { useSettings } from '../settings/useSettings';
import { FavoriteServerButton } from './FavoriteServerButton';
import { serverMenu } from './homeMenus';
import styles from './ServerEntry.module.css';

/**
 * A server's entry in the home sidebar (`children`, its `NavItem`), an organization, this computer or a server: a star
 * on hover adds it to the favorites or takes it out, as its menu does on a right click. Folded, the rail's tiles show no star; the menu stays.
 */
export function ServerEntry({ server, children }: { server: string; children: ReactNode }) {
  const favorite = isFavoriteServer(useSettings().favoriteOrganizations, server);
  const rail = useInRail();
  return (
    <ActionContextMenu entries={() => serverMenu(server, favorite)}>
      <div className={styles.entry} data-starred={!rail || undefined}>
        {children}
        {!rail && <FavoriteServerButton server={server} size="small" className={styles.star} />}
      </div>
    </ActionContextMenu>
  );
}
