# Deleted items

Restore deleted files (`openRestoreDeleted`, `RestoreDeletedDialog`) is a dialog that lists the files and folders
deleted in the workspace's repository, on any branch, and brings them back into the workspace. Restoring itself works
as in a diff: see diff.md "Restoring deleted items". The sandbox is `scripts/sandboxes/deletes.sh`.

## Where it opens

Finding a deleted file is rare, so it has no view of its own: a dialog does it, found where people look for a file.

- The command palette's "Restore deleted files…" (`workspace.restoreDeleted`) and the Files view's header button
  list the whole repository.
- A folder's menu in Files ("Restore deleted files…", `fileMenu`, last, after Delete) lists what was deleted under
  that folder (`deletionsUnder`), the folder itself included; the workspace root lists everything.
- Only a workspace opens it: a repository explored without one has nowhere to restore into.

## What it lists

- **One `cm find removed` per filter** (`deletedItemsArgs`, `FOUND_DELETED_ITEMS`): the time range and the people
  picked go into the query (`deletedItemsQuery`); the text filters what was read. It is a `SLOW_CHANGING_QUERY`: only
  new changesets delete items, and those refresh it (`isAffectedByNewChangesets`, `isAffectedByCheckinOrUpdate`).
  It starts on everyone's deletions of the last month (`useDeletedItemsFilters`).
- **A process of its own.** `cm find removed` takes seconds on a large repository: measured on a busy cloud one,
  5 s for the last month (435 deletions), 17 s for the last year (2,686) and 3 s for one person's, any time. So the
  service runs it with `executeRecords`, never in a pooled shell, where it would stall every read behind it.
- **A record is a deletion, not an item.** An item deleted again after it came back, or deleted on a branch and then
  by the merge of that branch, is listed once per deletion, keyed by the deletion's own `{id}`. `{changeset}` and
  `{branch}` are those of the folder revision that lost the item, so the changeset that deleted it. `{comment}` is not
  that changeset's comment, so it isn't read. A folder deleted with its files is one record: its files aren't listed.
- **No item type.** `cm find removed` doesn't say whether the item was a file or a folder, in `--format` or `--xml`,
  so every row has the same icon rather than a guess by name.
- **Paths by place** (`deletedItemPathReader`): in a workspace `cm` prints where the item would be on disk, even with
  `on repository`, read with `PrintedWorkspacePaths`; outside one it prints the server path with the OS's separator
  (`\src\Enemy.cs` on Windows). Both become the repository's path, composed (NFC).
- **A cap, not a sort.** `cm` sorts no deletion ("The object type removed cannot order by date", by changeset too), so
  a `limit` keeps whichever records it reads first, not the newest. The dialog reads at most `DELETED_ITEMS_LIMIT`
  (5,000), asking for one more to tell there are more (`deletionsShown`), and then its footer asks for a shorter time
  range (`moreDeletionsNote`).
- **Unity `.meta` files** deleted by the same changeset as their asset share its row (`deletedItemPairs`, `MetaTag`)
  and come back with it ("Restore with its .meta").

## Restoring

Restore (the footer's button, Enter, a double-click and the menu) and, for one item, Restore to… bring deletions back
as pending changes (`deletedItemMenu`, `activatedRestores`, `restoreDeletedItems`). The dialog closes as the restore
starts; its outcome shows as any operation's does. A row's menu also opens the diff of the changeset that deleted it,
on the item, to see what else that changeset did; the dialog closes first.

- **From the changeset before the deletion.** A listed deletion knows only the changeset that deleted it, which holds
  no revision of the item ("The selected changeset doesn't contain a revision for the item"). So it goes to main as an
  `ItemDeletion`, and `cm undelete` takes `itemid:<item>#cs:<parent>` (`undeleteArgs`): the item as the parent of
  that changeset held it, a folder with everything it held. A deletion that is the first changeset of a branch has
  the changeset the branch started from as its parent, which holds the item too.
- **The parents, read together.** Main reads the parents of every deleting changeset restored at once, after its
  checks and before the first `cm undelete` (`restoreDeletedItems`, `deletionParentsReads`):
  `cm find changeset where ignorehidden = 'true' and changesetid >= <first> and changesetid <= <last>`, one range per
  cluster of changesets no more than `PARENTS_RANGE_GAP` (200) apart, as `cm` has no `in (…)` and ids are never ORed.
  Deletions far apart cost a read each, never every changeset between them. `ignorehidden` keeps a hidden branch's
  changesets in.
- **One restore per path.** A path selected more than once comes back as its newest deletion left it
  (`deletedItemRestores`): a second restore to the same place would be refused.
- Where the item comes back, what `cm` refuses and how many are restored without asking work as in a diff (diff.md
  "Restoring deleted items"): a place already taken, a folder that's gone and an item the workspace still has are told
  in the app's words, with Restore to… or Show in Files.

Tried and dropped: reading each deletion's revision id as the official clients do, from its folder's revision before
the deletion. `cm` has no command for that, and one read per item would cost a server call per row.
