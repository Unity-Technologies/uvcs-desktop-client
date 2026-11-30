import { ChevronDown, ChevronUp } from 'lucide-react';
import { DetailsDisclosure } from './DetailsDisclosure';
import { IconButton } from './IconButton';
import { useDetailsLayoutStore } from './detailsLayoutStore';
import { PropertyList, type Property } from './PropertyList';
import styles from './MoreDetails.module.css';

/**
 * The chevron that shows and hides a details panel's properties, at the end of its meta row (docs/architecture/lists.md
 * "List and details"): open or closed for every panel alike (`moreDetailsOpen`).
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

/**
 * The properties' toggle as a line of its own, for a panel with no meta row for the chevron to sit on (a file's in
 * Files): a chevron alone on a line would say nothing of what it opens.
 */
export function MoreDetailsDisclosure() {
  const { moreDetailsOpen: open, set } = useDetailsLayoutStore();
  return (
    <DetailsDisclosure open={open} onToggle={() => set({ moreDetailsOpen: !open })}>
      More details
    </DetailsDisclosure>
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
