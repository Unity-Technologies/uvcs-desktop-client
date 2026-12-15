import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { useInRail } from '../../ui/nav/railContext';
import { NavItem } from '../../ui/nav/SidebarNav';
import { toggleSidebar } from './sidebarStore';
import { hotkey } from '../../lib/shortcutRegistry';

/** The sidebar's own fold/unfold entry, at its foot. */
export function SidebarToggleItem() {
  const rail = useInRail();
  return (
    <NavItem
      icon={rail ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
      label={rail ? 'Expand sidebar' : 'Collapse sidebar'}
      railLabel="Expand"
      shortcut={hotkey('toggleSidebar')}
      onClick={toggleSidebar}
    />
  );
}
