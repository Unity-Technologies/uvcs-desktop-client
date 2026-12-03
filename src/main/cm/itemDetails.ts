import type { ItemDetails } from '@shared/domain/explorer';
import { integerValue, layoutFormat, type RecordLayout } from './formatRecords';
import { onLinksThemselves } from './symlinkArgs';

const ITEM_DETAILS_FIELDS = ['ServerPath', 'Status', 'RevisionChangeset', 'Owner', 'Hash', 'RepSpec', 'Changelist', 'XlinkTarget', 'UnderXlinkTarget'] as const;

type ItemDetailsField = (typeof ITEM_DETAILS_FIELDS)[number];

/**
 * What `cm fileinfo` tells of a workspace item, as records: `--xml` fails the whole command on any value holding a
 * control character ("'␐', hexadecimal value 0x10, is an invalid character"). The values print as `--xml` prints
 * them: a private or added item's changeset as -1, and nothing where an item has no owner, hash or repository.
 */
export const ITEM_DETAILS: RecordLayout<ItemDetails, ItemDetailsField> = {
  fields: ITEM_DETAILS_FIELDS,
  read: (value) => ({
    serverPath: value('ServerPath'),
    status: value('Status'),
    loadedChangeset: integerValue(value('RevisionChangeset')),
    owner: value('Owner'),
    hash: value('Hash'),
    repository: value('RepSpec'),
    changelist: value('Changelist'),
    xlinkTarget: value('XlinkTarget'),
    underXlinkTarget: value('UnderXlinkTarget'),
  }),
};

/**
 * `cm fileinfo` of one item, by its absolute path, a link as itself. Its `--encoding` sets only `--xml`'s output: on
 * Windows a pooled `cm shell` prints the records in UTF-8, and a process of its own runs as a shell for it
 * (`printsInConsoleCodePage`).
 */
export function itemDetailsArgs(absolutePath: string): string[] {
  return onLinksThemselves('fileinfo', absolutePath, layoutFormat(ITEM_DETAILS));
}

/**
 * The one item `cm fileinfo` was asked about, of the records it printed. Any other count is refused, not guessed at:
 * a name holding a record or field separator (`RECORD_SEPARATOR`, `FIELD_SEPARATOR`) splits or shifts its record.
 */
export function theItemDetails(told: readonly ItemDetails[]): ItemDetails {
  const [details] = told;
  if (!details) throw new Error('cm fileinfo returned no information for the item.');
  if (told.length > 1) throw new Error(UNREADABLE_NAME_MESSAGE);
  return details;
}

/** Why `cm fileinfo` printed more records than the items it was asked about, and what to do. */
export const UNREADABLE_NAME_MESSAGE = "A name in this item's path holds a control character the app can't read. Rename it to see its details.";
