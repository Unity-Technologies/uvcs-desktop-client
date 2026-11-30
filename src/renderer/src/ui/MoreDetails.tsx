import { ChevronDown, ChevronUp } from 'lucide-react';
import { IconButton } from './IconButton';
import { useDetailsLayoutStore } from './detailsLayoutStore';
import { PropertyList, type Property } from './PropertyList';
import styles from './MoreDetails.module.css';

/**
 * The chevron that shows and hides a details panel's properties, at the end of the author's line: open or closed for
 * every panel alike (`moreDetailsOpen`). A line of its own ("More details") cost a row of every panel.
 */
export function MoreDetailsToggle() {
  const { moreDetailsOpen: open, set } = useDetailsLayoutStore();
  return (
    <IconButton
      className={styles.toggle}
      size="small"
      icon={open ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
      label={open ? 'Hide details' : 'Show details'}
      aria-expanded={open}
      onClick={() => set({ moreDetailsOpen: !open })}
    />
  );
}

/** The properties the chevron shows (`MoreDetailsToggle`): full name, dates, parent, repository, GUID… */
export function MoreDetails({ properties }: { properties: Property[] }) {
  const open = useDetailsLayoutStore((state) => state.moreDetailsOpen);
  if (!open) return null;
  return (
    <div className={styles.properties}>
      <PropertyList properties={properties} />
    </div>
  );
}
