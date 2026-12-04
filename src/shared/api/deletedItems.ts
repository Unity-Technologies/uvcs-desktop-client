import type { DeletedItem } from '../domain/deletedItem';
import type { Place } from '../domain/place';
import type { QueryFilter } from '../domain/query';

export interface DeletedItemsApi {
  /** The items deleted in the place's repository, on any branch, filtered on the server by date, owners and `limit`. */
  list(place: Place, filter: QueryFilter): Promise<DeletedItem[]>;
}
