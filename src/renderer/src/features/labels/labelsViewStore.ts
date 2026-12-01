import { EVERYONE } from '../../lib/peopleFilter';
import type { DateRange } from '../../lib/dateRange';
import { createViewFilters, type ViewFilters } from '../../lib/viewFilters';

interface LabelsFilters extends ViewFilters {
  since: DateRange;
}

export const useLabelsViewStore = createViewFilters<LabelsFilters>('labels-view', { text: '', people: EVERYONE, since: 'anyTime' });
