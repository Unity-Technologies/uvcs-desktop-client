import { House, Layers, Settings } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import type { ServerProfile } from '@shared/domain/repository';
import { ServerIcon } from '../../components/ServerIcon';
import { useListFilter } from '../../lib/listFilter/useListFilter';
import { describeServer } from '../../lib/servers';
import { NavGroups } from '../../ui/nav/NavGroups';
import type { NavSection, NavSectionItem } from '../../ui/nav/navSection';
import { NavFooter, NavItem, Sidebar } from '../../ui/nav/SidebarNav';
import { HighlightQuery } from '../../ui/Highlight';
import { CenteredSpinner } from '../../ui/Spinner';
import { useCommands } from '../commands/commandStore';
import { openSettingsDialog } from '../settings/SettingsDialog';
import { useSettings } from '../settings/useSettings';
import { useSidebarCollapsed } from '../shell/sidebarStore';
import { SidebarToggleItem } from '../shell/SidebarToggleItem';
import { AccountSwitcher } from './AccountSwitcher';
import { accountSwitchCommands } from './accountSwitcherMenu';
import { homeServersOf } from './homeAccount';
import { showHomeAccount } from './homeAccountStore';
import { isSameSection, WELCOME, type HomeSection } from './homeSection';
import { OrganizationEntry } from './OrganizationEntry';
import { OrganizationFilter } from './OrganizationFilter';
import { noOrganizationMatches, sidebarFilter, typedFilterFor, type TypedFilter } from './sidebarFilter';
import { canBeFavorite, filterableServers, organizationTexts, serverEntryDetail, serverGroups, serversFound } from './serverGroups';
import { useHomeAccount } from './useHomeAccount';
import { ServerMonogram } from './ServerMonogram';

interface HomeSidebarProps {
  section: HomeSection;
  onSelect: (section: HomeSection) => void;
}

export function HomeSidebar({ section, onSelect }: HomeSidebarProps) {
  const { accounts, shown, reading } = useHomeAccount();
  const rail = useSidebarCollapsed();
  const { favoriteOrganizations } = useSettings();
  // The filter's text, for the account it was typed for: picking another account empties it (`typedFilterFor`).
  const account = shown?.id ?? '';
  const [typed, setTyped] = useState<TypedFilter>({ account, text: '' });
  if (typed.account !== account) setTyped(typedFilterFor(typed, account));
  useCommands(useMemo(() => accountSwitchCommands(accounts, shown, (account) => showHomeAccount(account, accounts)), [accounts, shown]));

  // `railLabel`: the short name the folded sidebar's tile shows, where "All workspaces" and "This computer" would wrap.
  const item = (target: HomeSection, icon: ReactNode, label: string, words: { detail?: string; railLabel?: string } = {}): NavSectionItem => {
    const active = isSameSection(section, target);
    return {
      key: label,
      active,
      element: (
        <NavItem icon={icon} label={label} railLabel={words.railLabel} detail={words.detail} active={active} onClick={() => onSelect(target)} />
      ),
    };
  };
  const serverItem = (profile: ServerProfile): NavSectionItem => {
    const { server } = profile;
    const { label } = describeServer(server);
    // Folded, every organization would be the same icon: their initials tell them apart.
    const icon = rail && server !== 'local' ? <ServerMonogram label={label} /> : <ServerIcon server={server} />;
    const railLabel = server === 'local' ? 'Local' : undefined;
    const entry = item({ kind: 'server', server }, icon, label, { railLabel, detail: serverEntryDetail(profile, rail) });
    if (!canBeFavorite(server)) return entry;
    // Marked by the filter, which looks only at organizations' names (this computer and the servers are never marked).
    const element = <HighlightQuery query={organizationQuery}>{entry.element}</HighlightQuery>;
    return { ...entry, element: <OrganizationEntry server={server}>{element}</OrganizationEntry> };
  };
  const servers = useMemo(() => homeServersOf(accounts, shown), [accounts, shown]);
  const filter = sidebarFilter({ servers, reading, rail, account, typed });
  const organizations = useMemo(() => filterableServers(servers), [servers]);
  const { shown: organizationsFound, shownQuery: organizationQuery } = useListFilter(organizations, organizationTexts, filter.text);
  const groups = serverGroups(serversFound(servers, organizationsFound), { favorites: favoriteOrganizations });
  const serverSections: NavSection[] = reading
    ? [{ label: 'Servers', items: [{ key: 'loading', element: <CenteredSpinner /> }] }]
    : groups.map((group) => ({ label: group.label, items: group.servers.map(serverItem) }));
  const filterSection: NavSection = {
    items: [
      {
        key: 'filter',
        element: (
          <OrganizationFilter value={filter.text} onChange={(text) => setTyped({ account, text })} noMatches={noOrganizationMatches(groups)} />
        ),
      },
    ],
  };

  // Expanded, the servers scroll under these, which stay in place (`navFit`); on the rail these show first and More
  // holds what doesn't fit.
  const fixedSections: NavSection[] = [
    {
      label: 'Workspaces',
      items: [item(WELCOME, <House size={15} />, 'Home'), item({ kind: 'all' }, <Layers size={15} />, 'All workspaces', { railLabel: 'All' })],
    },
    ...(filter.shows ? [filterSection] : []),
  ];

  return (
    <Sidebar width={232} rail={rail}>
      {shown && <AccountSwitcher accounts={accounts} shown={shown} />}
      <NavGroups sections={[...fixedSections, ...serverSections]} scrollsFrom={fixedSections.length} />

      <NavFooter>
        <NavItem icon={<Settings size={15} />} label="Settings" onClick={openSettingsDialog} />
        <SidebarToggleItem />
      </NavFooter>
    </Sidebar>
  );
}
