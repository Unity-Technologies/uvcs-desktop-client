import { EVERYONE } from '../../lib/peopleFilter';
import type { DateRange } from '../../lib/dateRange';
import { createViewFilters, type ViewFilters } from '../../lib/viewFilters';

interface DeletedItemsFilters extends ViewFilters {
  since: DateRange;
}

/** Everyone's deletions of the last month: what someone else deleted is as likely to be missed as one's own. */
export const useDeletedItemsViewStore = createViewFilters<DeletedItemsFilters>('deleted-items-view', { text: '', people: EVERYONE, since: 'lastMonth' });
