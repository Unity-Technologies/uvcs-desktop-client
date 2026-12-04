# Incoming

Incoming (`features/incoming`) shows what the branch has that the workspace doesn't, what of it collides with local
changes, and the update that takes it. How the app learns there is something incoming (the incoming check, the chip,
its card) is docs/architecture/renderer.md "Refresh"; this is the view.

## Changesets, then files

The left pane is the incoming changesets above the files, as every list of changed files shows them (docs/architecture/lists.md
"Lists of changed files"). The files are what Incoming is for:

- **The changesets** (`IncomingChangesetList`) are listed as a branch diff lists its own (`ChangesetFold`,
  `ChangesetStepList`: docs/features/diff.md "A branch's diff" says how its fold, rows, filter, steps, ⌥⇧↓ ⌥⇧↑, height
  and selection work): "All incoming changes" stands apart above them, the whole update, and folds them
  at its end ("Changesets ⌄"); under it, one line each, oldest on top. Why the same as a branch diff: both are a set of
  changesets read all together or one by one, and a header of its own over the list ("Changesets 3") was tried in both
  and read as a section's title, too quiet for what decides what the files are. Unlike a branch diff's, the list starts
  open, since what came in, and from whom, is what Incoming is for; folded, it stays folded across sessions
  (`useIncomingViewStore`), the row alone, as a branch diff's (how many came in, the view's header says; who, the
  list). Folding goes back to the whole update. Nor does it hide with one changeset, as a branch diff's
  does (`showsChangesetList`): that changeset's comment and author are the news. While Incoming checks, the row and the
  list's skeleton hold their places (`IncomingChangesetsReading`). Each row is what the list of changesets read
  (comment, author, date): nothing is asked of `cm` per row, and no row counts its files. It holds the changesets read
  so far, 200 at a time (`useIncomingChangesetList`), the newest first: while older ones remain, "Show 200 more"
  (`IncomingShowMore`) sits above the oldest shown, where the older ones it reads go (`showMoreBeforeKey`, a
  `DataTable` separator), and the counts say "200+" (ARCHITECTURE.md "Server budget"). Pressed from the keyboard, the
  selection lands on the newest of the page read, right above (`showMoreLanding`), so ↑ goes on back in time.
- **"All incoming changes"**, where Incoming opens, lists the whole update: the diff from the loaded changeset to the
  head that Incoming reads anyway. The files that collide with local changes (changed on both sides, or changed
  locally and deleted, moved or replaced on the branch, diff.md "A path replaced": `collidesWithLocal`) are a group of their own, "Conflicts with your
  changes", before "Changes to apply" (`incomingFileContent`), in the merge page's words: an update with conflicts is
  a merge. A file whose permissions alone changed on the branch has no content to merge, so it is never a conflict
  (diff.md "Only the permissions changed"). With no conflicts there are no groups. No header over the files
  names them, as in a branch diff: the row selected above does, the update bar says what updating does to the
  workspace (`updateBarMessage`), the filter counts the files and the groups their conflicts (`incomingFilesLabel`
  names them for screen readers). A header of their own, "All incoming changes" over "14 changes to apply · Your local
  changes stay as they are", tried, said again what the row and the bar above it said. The "!" chip filters the conflicts ("Conflicts with your changes", `INCOMING_TONE_LABELS`).
- **A changeset** lists the files it changed and shows its details as History does (`ChangesetDetails` without its
  own files: they are the list). Its files are its diff, read once its row stays selected (`useSettledValue`) and kept
  for good: the very query its details panel elsewhere reads (`useDiffEntries`, one `cm diff cs:N`), so arrowing
  through changesets reads none of those it passes, and coming back to one reads nothing. "All incoming changes", a
  click above, goes back to all of them.
- **Several changesets** (Shift or ⌘/Ctrl-click, Shift+↓/↑) list what they did together: their own range diff, from
  the oldest one's parent to the newest (`IncomingScope` `span`, `incomingScopeOf`; one `cm diff cs:A cs:B`, cached
  as immutable), opened on the first file
  (`firstIncomingFile`). Like a changeset's, those files are what the changesets did, without the conflict groups: only
  the whole update merges, and its files are the incoming changes' own read, which a range can't stand in for.

A file selected shows its diff: across the whole update, or what its changeset did. A file that conflicts shows the
conflict panel only in "All incoming changes", where conflicts are resolved: the update merges the whole of it. In a
changeset it shows what that changeset did, its conflict mark still on its row.

A Unity asset's `.meta` is listed with it (docs/architecture/lists.md "Lists of changed files", "A Unity asset with its `.meta`"), unless the meta collides with local
changes (`pairIncomingMetas`): a conflict is decided on its own, so it keeps its own row.

## Menus

A file's menu is a diff's (`diffEntryMenu`, on `changedFileMenu`: history, annotate, open or save the revision, Copy),
read from the scope's diff (`incomingDiffTarget`; built by `incomingFileMenu`). In "All incoming changes" the conflicts
selected add what the merge page's do (`conflictMenuEntries`, docs/features/merge.md): one of them "Resolve in <tool>"
(the file's own), "Resolve with ▸" any other this once, and "Open version ▸ Yours / Incoming / Base" (Yours is the workspace file), any "Keep yours" and "Keep incoming" ("Keep base" too when
each has one), for several at once too, and Start over once decided. A changeset's files add none: they are what it did. A changeset's
row has the changeset's menu (`changesetMenu`), the same as in History.

## Updating

The update bar (`UpdateBar`, `collisionMessages`) says what updating does and waits for every conflict to be decided;
conflicts resolve with the merge page's panel and runs (docs/features/merge.md). Keeping the base keeps the revision the
workspace had loaded: its text as read, or, for a binary, the file undoing the conflicting files writes back, copied
before updating (`saveBasesKept`; downloaded by `cm cat` only where undoing left no file). A base that can't be saved
stops the update and puts the local versions back. Sandbox: `scripts/sandboxes/incoming.sh`.

### A read-only xlink the update moves

`cm update` won't point a read-only xlink elsewhere while the workspace has any pending change, colliding or not
("Read-only Xlinks changes are not currently supported by the Incoming Changes…"). A writable xlink doesn't stop it.
`cm diff` prints every xlink as `X`, so when the update moves one, the incoming read lists the xlinks' folders once
(`readMovedReadOnlyXlinks`, `xlinkFoldersArgs`: `cm ls` names an xlink `Name -> xlink -> …` or `… wxlink …`) and keeps
the read-only ones (`readOnlyXlinks`). With anything pending they stop the update (`ReadOnlyXlinkStop`,
`findReadOnlyXlinkStop`, worked out again as the local changes change, like the conflicts), and the update bar says so
before anything is merged (`readOnlyXlinkBar`):

- **Update with my changes** (`updateBringingChanges`) shelves every change, switches the workspace to its own branch's
  head and merges the shelve back: the switch's bring (docs/features/shelves-and-switching.md), which `cm switch` does
  on a clean workspace. A file changed on both sides waits in the shelve, and the toast leads to its merge.
- **Changes inside a read-only xlink it moves** can't be shelved (`cm`: "It is not possible to modify items in a
  readonly xlink"): the bar asks to undo them, and offers no update.

The listing costs each folder's children (the root's, for an xlink at the top), in one command, read for Incoming
only: an update that merges reads no kinds. It lists the xlinks as loaded, so their kinds are the workspace's, and it
reads only xlinks the update points elsewhere (`changed`), not those it adds, deletes or moves. A folder `cm ls` can't
list fails the whole listing, which then tells nothing; a plain update `cm` refuses for this leads to Incoming in plain words
(`explainUpdateConflicts`, `updateStoppedByReadOnlyXlinks`). The official clients' Incoming refuses any read-only xlink
change, pending changes or not; a clean workspace updates here as usual. Sandbox: `scripts/sandboxes/xlink-conflicts.sh`
(its `-behind-changed` workspace).

### Files an update couldn't write

`cm` writes every file it can and fails at the end when some couldn't be written (a file another program holds
open, on Windows above all), after moving the workspace all the same: its changeset, and a switch's branch, are the
target's. So a failure that names only such files isn't one: `runUpdating` (`main/workspace/`) returns them
(`readFilesNotUpdated`, `FileNotUpdated`), and every update and switch hands them back with its result
(`UpdateOutcome.notUpdated`, `SwitchResult.notUpdated`); a switch with changes then goes on as if nothing failed,
since rolling back would undo a switch that landed. `cm update` and `cm switch` name each file in their summary
(`Error updating '<path>': <message>`); `cm partial update` prints the OS's message alone, the path quoted inside it
(only the messages of a file that couldn't be written count: "The process cannot access the file…", "Access to the path…"),
and skips a file changed locally ("The item won't be downloaded because it is already changed…", its path relative).
A line starting `Error:` refuses the whole command (a file locked before it starts, a private file where a folder goes),
which fails as before. The words are `cm`'s English ones: in another language the failure shows as it always did.

Afterwards `offerFilesNotUpdated` opens `FilesNotUpdatedDialog` (`notUpdatedViewOf`) with each file, why, and a
checkbox, every file checked at first. Under the list, the selected file (the first, at first; the arrow keys move
it, `pathAfter`) shows what happened to it in `cm`'s words and what to do about it (`NotUpdatedDetail`). Its ways out
act on the checked files:

- **Try again** updates them, but those changed here, which an update skips again. Every other file checked, it runs
  the workspace's plain update, which brings them, since `cm` walks the whole tree even when it says the workspace is
  up to date (`cm update --fast` wouldn't); after a partial workspace's update of the items the user picked, it updates
  just those files, so it brings nothing they didn't pick. Some unchecked, it updates the checked ones:
  `cm partial update <paths>` in a partial workspace; in a standard one, one `cm update <path>` each
  (`fileUpdateCommand`), since `cm update` takes one path and `cm partial update` would make the workspace partial.
  `cm update <path>` refuses a workspace behind its branch, which it isn't after an update: it moved.
- **Discard my changes and update**, for files changed here (only a partial workspace skips them): `cm undo` of those,
  then `cm partial update` of every checked file, as the official client's "Update forced" does. `cm`'s own
  `--forced` changes nothing here, and doesn't help a file another program holds.
- **Open Incoming**, for files changed here: it merges them with their new version.

The dialog comes back with what's still old: the files that failed again, plus those the way out left alone (the
unchecked ones, and those changed here on Try again). "Workspace is up to date" shows only once none is left.

Sandbox: `scripts/sandboxes/update-errors.sh`.

## A workspace with nothing downloaded

`cm workspace create` puts a new workspace on /main at changeset 0, every repository's first, empty changeset, and its
first update downloads the branch (docs/architecture/main-process.md, "A new workspace"). From changeset 0, what's
incoming is the repository's whole history and every file in it: hundreds of thousands of changesets to count and a
diff of the whole tree, read on a server many people share, to tell someone who just made their first workspace what
they already know. So a standard workspace on a branch at changeset 0 (`hasDownloadedNothing`, `EMPTY_CHANGESET`) is
never counted or listed:

- **While its first update runs** (an update or a switch on it: `incomingCheckWaits`, `useIncomingCheckWaits`'s
  `downloading`), the check asks nothing. Incoming says "Downloading your files"; Changes holds back no next step for
  it, so the rest of its list shows (`incomingInputOf`); the chip shows the update, as for any update. When the update
  ends, the running-operations store keeps when (`rewritesEndedAt`), and `runOperation` reads the workspace info again,
  which said changeset 0 until then: the check keeps waiting while the info predates that end
  (`infoPredatesRewrite`), then starts under the new key, from the changeset the update loaded, as for any workspace.
  Meanwhile what an earlier check saw of the workspace is dropped (`summaryWhileChecking`), so no screen says "Update"
  for a moment after the update ended. Any other read of the info (a focus, a change to `.plastic`) keeps the check,
  and what it saw, as they were.
- **Otherwise** (its first update failed or was stopped), the check reads only the branch head (`readBranchHead`: one
  `limit 1` find, the partial check's) and returns `NothingDownloaded`. Incoming says "Nothing downloaded from
  <branch> yet" with Update, Changes offers the same as its next step, the status bar reads "Nothing downloaded",
  leading to Incoming (`workspaceContext`), the merge page says so over a merge (`behindHeadNotice`), and a review
  suggestion says so instead of applying (docs/features/code-reviews.md). Update, from any of them, runs
  `updateUnlessUpToDate`, which takes `updateToBranchHead`; while the check waits, `recheckIncoming` answers the
  `NothingDownloaded` it last saw, never another cached answer, and a check that failed updates as for any workspace.
  The chip, the sidebar and every count show nothing (`incomingChipState`, `incomingCount`, `chipUpdateStep`); the
  incoming changes are never read (`incomingChangesFor` is undefined), and should anything ask for them (the check
  failed, a check-in catching up), `readIncomingChanges` reads the head alone and answers `NothingDownloaded` too.
- **Checking in** from it: it is behind by the whole branch, uncounted (`behindBranch`'s `wholeBranch`), so the button
  reads "Update & check in" and the update brings the branch before checking in (`downloadAndCheckin`). Refused by
  `cm` instead (the check hadn't told yet), a dialog asks first ("Update before checking in"), and its answer reaches
  the caller, so the panel clears its comment once the check-in went in.
- **Files it added** stop its first update: `cm update --dontmerge` says it "detected conflicts" at an added file or
  folder where the branch has one, and at an added file in a folder the branch holds too. Incoming has nothing to
  merge them with, so the update says "Files you added stop the download. Shelve them or undo them, then update.",
  leading to Changes unless Changes is showing (`explainFirstUpdateConflicts`).
- **A branch with nothing on it either** (a new repository's workspace, which isn't updated) is up to date, read the
  same way: head 0 or none.
- **A workspace kept at changeset 0 on purpose**, with files of its own, reads the same: nothing has been downloaded
  from its branch, and Update is the way to get it.

How the app tells it costs no command: the loaded changeset is the workspace info's (`WorkspaceInfo.loadedChangeset`),
and the running update is the window's (`useRunningOperationsStore`). A partial workspace reports no changeset
(`loadedChangesetOf`), since it's marked partial before it opens (docs/features/partial-workspaces.md), and its check
compares only what it loaded. A dynamic workspace is created on the branch (`--tree=br:/main`, `workspaceCreateArgs`),
not on changeset 0.

## A partial workspace

A partial workspace on a branch loads no one changeset (docs/features/shelves-and-switching.md), so Incoming can't list the
changesets between the loaded one and the head: it lists the items the branch head would change in what the workspace
loaded, as `cm partial update` would bring them.

- **The check** (`checkPartialIncoming` in `useIncomingSummary`) reads the branch head (`readBranchHead`: one `cm find
  changeset … order by changesetid desc limit 1`) and, only when the head moved or an operation refreshed it, the
  comparison Incoming shows (`incomingChangesKey`); it counts items, never changesets (`PartialIncoming.itemCount`).
- **The comparison** (`readPartialIncomingItems`) is two listings and a status, whatever the head's distance: what the
  workspace loaded (`cm ls -R`, `LOADED_TREE_FORMAT`) with its local changes (`readPendingChanges`), then the head's
  version of the loaded folders (`cm ls <folders…> --tree=br:<branch>`, `HEAD_TREE_FORMAT`, batched by `fitsCommandLine`).
  Past `MOST_FOLDERS_LISTED_ONE_BY_ONE` folders, the head is one listing of the whole tree instead (`cm ls / -R
  --tree=br:<branch>`, `readHeadOfWholeTree`, in a process of its own), keeping only the loaded folders and what lies
  right inside them (`isInFolders`). `cm` resolves each path given to `ls --tree` on the server apart, a round of its
  own each: on a large repository, about 0.3 s a folder and 0.45 s inside an xlink, so 180 loaded folders took 80 s one
  by one, and the whole tree of 80,000 items takes 4.5 s, about what 15 folders cost. The limit sits above that
  crossover because the whole tree grows with the repository and the folders don't. A folder the head moved is still
  listed by its new path afterwards.
  `compareWithHead` pairs them by item id: changed, moved, removed or added, and a conflict where the item has local
  changes too. An item is added only when it's new (a greater item id than every loaded item, in a later changeset)
  in a folder the workspace loaded whole: a folder that also holds an older item the workspace left out was loaded in
  part, and an update leaves out what's new in it too. Ids and changesets miss an old folder created after the
  workspace loaded something else (a folder Big, never loaded, reads as new), so a loaded folder the head changed
  that holds an item the workspace doesn't have (`changedFoldersWithUnloadedItems`) is listed as it was at its loaded
  changeset (`readChildrenWhenLoaded`: `cm ls <folders…> --tree=cs:<N>`, one per changeset, run together, `treeListingArgs`): an
  item it held then existed, so the folder was loaded in part and nothing in it is added. A folder listed with its
  parent is one of the parent's children too, though `cm` prints it again as itself. Nor is anything added when
  that listing misses an item the workspace loaded in the folder: the folder kept an older revision than what it
  loaded (a partial workspace keeps its root at the one it was created with, changeset 0, empty), so the listing
  can't tell what it held (`unlistedIfWhole`). `cm ls -R` can print one item id for two loaded files, which the head
  lists apart: the one at the head's path stands for it, and neither reads as moved (`pathsByKey`).
- **Xlinks** are followed: the head lists the folders inside one through the workspace's branch, at their workspace
  paths, and its items belong to the xlinked repository. Their item ids say nothing about the workspace's (an xlink
  lists its target's root id, often the workspace root's own), so items are matched by id within their repository
  (`byScopedKey`, `enclosingXlink`), and each item inside an xlink names that repository (`PartialIncomingItem.repository`,
  `repositorySpec`), where its diff reads its revisions (`partialItemDiffEntry`). A folder inside an xlink was loaded
  at a changeset of the xlinked repository, so what it held then is listed there, at the path the xlink shows
  (`loadedListingOf`: `--tree=cs:<N>@<repository>`), and read back at its workspace path (`workspacePathOf`). `cm ls`
  lists an xlink as a folder (`dir`), never as an xlink, so both formats ask its `{name}`, which names its target
  (`parseXlinkName`), to tell it apart.
- **A folder the head no longer has** fails its listing, though `cm` lists
  the rest: it's listed again without it (`listHead`, `notInTreePaths`). If the head moved it, its parent's listing
  shows it at its new path, which a next pass lists (`movedFolderPaths`, never into another repository); otherwise it
  reads as removed.
- **The view** (`PartialIncomingSession`) is the shared list of changed files (`FileTreeList`: a list or a tree,
  filtered, its folders closing), in the groups of `partialItemGroups` (conflicts first, then changed, moved, removed,
  added; `partialItemTreeGroups`). Each row ends with its letter (`partialItemStatus`, its `partialItemDetail` line as
  the tooltip), and a file selected diffs the loaded revision against the head's (`partialItemDiffEntry`; a folder has
  none). Up to date, it says so alone, as a workspace on a changeset does
  (`incomingViewState`'s `upToDate`).
- **The chip** shows the 'items' state (`incomingChipState`) and its card the first items (`cardItems`,
  `PartialIncomingCard`).
- **Choosing what to bring**: every item, folder and group has a checkbox, all checked to start (`partialItemChecked`,
  `partialGroupCheckState`, `withItemsChecked`; the view keeps the unchecked keys, `UncheckedItems`).
  `partialUpdateSelection` turns the checked items into the paths `cm partial update` takes: a changed or removed item
  by its loaded path, a moved one at its loaded path and in the folder it moves into, an added one through its parent
  folder (the workspace doesn't load it yet; a parent the head adds too climbs to the first folder the workspace has,
  `existingParentOf`), and only the outermost of nested paths. A folder brings everything changed under it, so the
  update may bring unchecked items too: the selection lists what it brings (`brought`), and names no path (`'all'`)
  when that is every item, or when an added or moved item lands at the top of the workspace.
- **Updating** (`updatePartialToIncoming`) runs `cm partial update`, with the selection's paths or none. An item
  changed locally keeps the local version until it is checked in, shelved or undone, unless it is merged (below). The
  update bar says what updating brings, which unchecked items a folder brings along, what it merges and the conflicts
  it leaves alone (`partialUpdateMessage`). Its button (`partialUpdateButton`) shows while the update brings an item
  that doesn't conflict or a merge, and waits for every merge it brings to be decided (`canUpdateSelection`). An
  update stopped by a conflict leads to Incoming (`explainUpdateConflicts`). The update's count leaves out the
  conflicts it doesn't merge, which keep the local version (`conflictsIn`).
- **Merging a conflict**: a file changed both locally and on the branch (`partialUpdateConflicts`: kind 'changed', not
  a folder, in no folder the branch moved) shows the conflict panel a standard workspace's Incoming shows
  (`useFileConflicts`, `FileConflictPanel`) instead of its diff, merging the loaded revision, the head's and the local
  file. Its type isn't listed, so a binary is told by its bytes. Once every such file the update brings is decided
  (`PartialMerges`, `partialUpdateMerges`), the button reads "Update and apply merges" and updates with the user's
  merge (`merge.updatePartialResolvingConflicts`, `updatePartialWithMerge`): the file ends at the head's revision,
  with the merged content as a local change (checked out again if it was). A file the branch moved or removed, or
  moved a folder of, has no merge and keeps the local version: updating would take it away from where its merge is
  written. The renderer passes the conflicts it already listed, so the merge reads nothing again. As in a standard
  workspace, the merge is written as decided even if the head moved on after Incoming listed it.

Sandbox: `scripts/sandboxes/partial-operations.sh`.
