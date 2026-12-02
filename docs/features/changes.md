# Changes

What the Changes view does with pending changes that the rest of the app doesn't show. The list itself (rows, order,
List or Tree, groups) follows docs/architecture/lists.md "Lists of changed files" and "Item rows". Find in files (⇧⌘F)
searches the text of the changes listed, the files on disk and the revisions loaded: docs/features/find-in-files.md
"In Changes".

## The check-in's comment

Written in the rich comment editor (docs/features/rich-comments.md "Writing"): a summary, holding no button, and a
description. The description's footer (`DescriptionFooter`, `descriptionFooterButtons`) is a quiet row at its
bottom-left, as GitHub Desktop draws its own: small muted icon buttons apart by hairlines, each named by its tooltip.
**Recent comments**, while there are some, opens the repository's comments checked in lately ("Recent comments are per
repository" below), a pick filling the summary and the description (`recentCommentPick`); **Change requests to apply**, with their count, while the check-in offers some
(docs/features/code-reviews.md "Applying change requests"). While it shows, the description is taller by its row
(`DESCRIPTION_FOOTER_HEIGHT`), so it takes none of the room to type. With neither, there's no footer and the description is
as it always was.

## Nothing pending: the next step

With nothing pending, the pane beside the empty list reads as a page (`NothingPending`): a heading on the left, "No
pending changes" (after a check-in or an update, "Checked in cs:4" with its summary and Copy link: `SuccessHeading`),
then one list of what to do next (`SuggestionList`, `SuggestionRow`). Every row reads in two lines, what it does and a
soft line under it, with its buttons on the right.

- **The next step, one at most, first** (`changesNextStepOf`, its words `nextStepCardOf`). In order:
  1. **New changesets on the branch**, with Update: nothing more checks in until the workspace is updated. Who checked
     them in shows as faces and names; a partial workspace counts its items, and one that has downloaded nothing says
     nothing has been downloaded from the branch yet (docs/features/incoming.md "A workspace with nothing downloaded").
  2. **The task's own step** (docs/features/merge.md "The next step, in Changes"): create its merge request, get it
     ready, apply its change requests, merge it, and once merged, where it landed (`FinishedTaskCard`).
  3. **A shelve of the user's made on the very changeset loaded** (`shelveToResume`), with Apply (the shelve stays) and
     View. Changes a switch or an update left are "Welcome back"'s (`LeftChangesBanner`), not offered here. Its ✕ stops
     offering that shelve in this repository (`RepositorySettings.dismissedShelves`).
  4. **A merge request waiting for its reviewers**: last, as there's nothing to do but watch.
  5. **Off a branch** (a changeset, a label, a shelve), a switch to one: nothing new comes in there.
- **Tinted only when it holds the user back** (`holdsBack`): new changesets, as nothing more checks in until the
  workspace is updated, take the accent's lightest wash, as the top bar's incoming chip does (`IncomingChip`). The other
  steps stay plain: their primary button says what to do first, and a tint on every step would say nothing.
- **No row shows only to be replaced**: while something ranked higher is still read, the list waits (`reading`;
  `taskStepSettled` says when the task's step is final), then shows whole, so no row slides in above one the user may
  be about to click. What ranks lower never waits for what ranks higher, and a read that failed holds nothing back
  (`incomingInputOf`, `shelveInputOf`).
- **Always under it**: start a new task on a branch (`newBranchFromWorkspace`), open the workspace in the user's editor
  (when it opens folders) and in the file manager (`workspaceShortcutRowsOf`, drawn by `WorkspaceShortcuts`). Their second line says where else it's done,
  with the shortcut as key caps: "Branch menu or ⌘B", "File menu or ⇧⌘A", "File menu or ⇧⌘R"; the next step shows
  its own (Update's ⇧⌘U), and every button's tooltip too.
- **What it reads** (`useChangesNextStep`): the task's step is `useTaskNextStep`'s reads, what came in the incoming
  check's (`useKnownIncomingSummary`), the shelves the header's "Your shelves" (`useMyShelves`), what the workspace is
  on its info. Its one read of its own is the repository's GUID (`useRepositoryGuidRead`), which keeps the shelves the
  user dismissed, asked for only while a shelve made here could be offered: free once a listing taught it, else one
  listing of the server. One that can't be read lets the shelve show. Only a button runs anything else.

Rejected: suggesting the reviews that wait for the user (they aren't Changes' business, and there can be many: a "My
work" page is the place); locks the user holds and shelves from elsewhere on the branch (each would cost a server read
on every visit); saying the step as the empty state's sentence (a long title in a sentence reads badly, and a lone
"Open" says nothing); a card under a centered "No pending changes" (three kinds of thing on one screen read as clutter).

Under a list holding only files never checked in, the task's step shows alone, its most useful action quiet
(`MergeTaskSuggestion`).

## Changelists and status groups in the list

- **Grouping by changelist** is the view menu's "Group by ▸ Changelist" in Changes alone (`usePendingChangesViewStore`'s
  `grouping`, `FileListViewOffer.changelists`), with grouping by status beside it: both on, each changelist holds a
  group per status (`layoutChangeRows`, `ChangeGroup`). A status group's header has its badge, its checkbox and its
  count; its menu acts on its changes (`menuTargetOf`), and dropping changes on it moves them into its changelist,
  which lights whole (`changelistHeadersOf` reads only the changelists' headers).
- **Moving changes to a changelist turns the grouping on** (`moveToChangelist`, `moveToNewChangelist`): otherwise the
  move, or a new empty changelist, would look as if nothing happened. Moving back to the default changelist doesn't.
- **Indentation** (`changeRowLevels`): once the list is a tree or grouped, every row leaves a column for the chevrons
  (`RowLevels.chevronColumn`), and what a changelist, a status group or a folder holds starts a level in: its rows'
  chevrons under its checkbox, their checkboxes under its icon. A flat list without groups stays flush. The summary's checkbox
  lines up with the top-level ones (`topLevelCheckboxInset`).

A file checked out and left as it was keeps the C of every checkout and adds a small "No edits" tag (`showsNoEdits`,
`NoEditsTag`), and its C's tooltip, wherever the C shows, reads "Checked out, No edits" beside an edited file's
"Checked out, Changed" (`changeStatus`): with many checkouts, hovering each C to tell them apart doesn't scale.
It stays ticked and in the Changed group, since checking it in releases it; "Undo unchanged checkouts" in the summary's
menu releases them all. A checked-out folder never has the tag: its checkout comes with what changed under it; nor
does a file a merge checked out, since checking it in records the merge. A
separate badge for these files was dropped: two kinds of C read alike in a long list.

A Unity asset and its `.meta` are one row (docs/architecture/lists.md "Lists of changed files", "A Unity asset with its `.meta`"): checking, undoing, adding, checking out, moving
to a changelist and the filter rules take the meta along; "Open .meta" and "Open .meta diff" open the meta alone.

## Changelist menus

Grouped by changelists, every changelist's header offers one menu (`changelistMenu`), by right-click, the menu key or
its "…" on hover (lists.md "Row actions"), the default changelist's included (`menuTargetOf` gives it `changelist: null`): "Check in this
changelist" and "Shelve this changelist" (shelves-and-switching.md, "A changelist at a time"), "Move to changelist ▸"
and "Undo N changes…", which act on all its changes, those the filters hide too (`changesByChangelist`, the default
changelist's under `null`). A user changelist adds "Rename…", "Edit description…" and "Delete changelist…"; the default
one can't be renamed, described or deleted, so they aren't offered rather than shown disabled. An entry nothing applies
to is left out ("Shelve" for private files alone), and a header whose menu would be empty (the default changelist
holding only ignored or cloaked files) has no "…" (`changelistHasMenu`, asked on every render; the menu itself is built
only as it opens).

"Move to changelist ▸" on a header clears Changes' filters first, as readying a check-in does: the changes they hide
move too, and the list then shows every one that moved ("New changelist…" clears them once a name is given, so
cancelling leaves them). As every move to a changelist (`moveToChangelist`), it checks out the changed files that
aren't yet (only checked-out and added items live in a changelist), then moves them all in one
`cm changelist <name> add`, however many: `CmClient` runs it as a process of its own past a few paths (`runsLong`),
which is a `cm shell` of its own like every operation (`processCommand`). Only the default changelist's header can need that
checkout, since a user changelist holds no item that isn't checked out or added; moving from it checks out every
changed file it holds, which may take locks, without asking: it is what selecting all its files and moving them does,
and that doesn't ask either.

What acts on some of a changelist's files (Include or Exclude, Add to version control, Check out, Copy, the filter
rules) isn't in it: the header's checkbox includes or excludes them all, and the rest is the files' own menu, on the
files selected or a folder right-clicked. Opening the files' menu on the default changelist's header was dropped: the
same kind of row offered two different menus.

## Deleting a file

"Delete…" is one entry for every change it can delete, as in Files, asked about once (`deleteChanges`). A private item
goes to the OS's trash (`TRASH_NAME`), where it can be restored. Every other change a checkin can delete
(`canBeDeleted`) goes through one `cm remove` of every path: an added, edited, checked-out or moved file goes off the
disk and becomes a delete, and one deleted outside the app has its delete recorded. A folder goes with everything in
it, edits included. The `cm remove` runs first and the trash last, so a failed `cm remove` leaves every file where
it was. The question says what can't come back (`deleteQuestion`): a private item is in the trash, an added one was
never checked in, so it's gone for good, and undoing the delete of an edited one brings back the checked-in
version, without the edits.

An asset's `.meta` goes with it only when it's listed joined to the asset (`withMetas`): an edited texture whose
`.meta` didn't change leaves its `.meta`, as Files' Delete does.

A locally moved item, a move only the disk knows (a file renamed outside the app), is deleted in two steps
(`changesToDelete`): `cm remove` refuses its new path, so it runs on the old path, which records the delete and
leaves the file at the new path as private; that file then goes to the trash, edits and all.

An item already deleted has nothing to delete. What a pending merge brought (a replaced item, or any change with
`mergeInfo`) gets no Delete: deleting it was never tried.

Delete takes the key Files deletes with (`deleteFile`, one key for both views, under "Lists" in Settings ▸
Keyboard): `deleteChangesCommand` runs it on the selected changes that can be deleted (`changesToDelete`, which the
menu shares). With none selected the key does nothing.

## Ignore, cloak or hide

"Ignore, cloak or hide ▸" (`filterRulesSubmenu`, in Changes and Files) adds rules to the workspace's `ignore.conf`,
`cloaked.conf` or `hidden_changes.conf`. Each list offers the selected items by path ("This item (/a/b.txt)…", one
rule each, leaving out the items a selected folder covers: `itemRulePatterns`), by the name they all share ("All items
named b.txt…", a bare name, which matches it in every folder, never offered for a name starting with `#` or `!`,
which the file reads as a comment or an exception: `sharedName`) and by the extension they all share ("All
.txt files…": `sharedExtension`); an option the selection doesn't share isn't offered. Every entry opens the rules in
a dialog (`askAndAddFilterRules`, `askFilterRules`), one per line, for the user to change before they're added (`rulesFromText` reads them),
since the right rule is often a pattern none of the entries suggests. Rules already in the file aren't added twice
(`withRules`). The check-in's notice of many private files ("Add Library/ to ignore.conf") adds its one rule
without the dialog (`addFilterRules`): its button already says what it writes. The legacy client's "Apply rules to all my workspaces" isn't offered: it writes `cm`'s own config
folder, which the app never touches (ARCHITECTURE.md "`cm` owns its files").

## Search matches: a move recorded by hand

`cm status` pairs an item deleted from disk with a private one as a local move only when their contents are alike
enough (Settings › Pending changes, "Similarity to consider a file moved": `moveSimilarityPercent`). A file renamed and
rewritten, or a folder renamed with its files changed, stays a deleted item and a private one, and checking them in
would lose the item's history. The detection can also pair the wrong items: the most alike, which the user knows
isn't the one. "Search matches…" in either one's menu pairs them by hand, with the detection on or off.

- **Who offers it** (`matchSideOf`, `features/pendingChanges/moveMatches.ts`): one change selected, with nothing
  else pending on it, a file or a folder (never a link or an xlink):
  - on the deleted side, an item deleted from disk outside `cm` (`locallyDeleted`);
  - on the new side, a private item, or a move the detection made (`isDetectedMove`: `locallyMoved`, its content
    changed or not), whose row is the item where it is now.

  Not an item deleted with `cm` (`deleted`): `cm move` can't find a revision for it ("Selector can't locate a
  revision"), and undoing the delete would put the file back on disk first. Not a new item inside a folder `cm` can't
  move into (`unversionedFolders`): a private folder, or one the detection moved, which is under version control only
  where it was ("… is a private directory. It can't be moved.").
- **What it offers** (`matchCandidates`): the other side of the same shape, files with files and folders with
  folders, as `cm move` of a file onto a folder moves it inside the folder. The likeliest first (`compareCandidates`):
  the same name (a move), then the same extension (a rename), then the closest folder, then path order. The dialog
  (`pickMoveMatch`) takes them from the pending changes the menu was built from, never a `cm status` of its own. While
  Changes hides private files (`showPrivate`), a deleted item has none to offer, and the dialog says where to show them.
  - Each detected move offers both its items: its new one to a deleted item, its deleted one, where it was
    (`oldPath`), to a new item. Each says what the detection paired it with ("Paired with Gun.cs", `pairingTag`), and
    a pick records that move instead: `cm move` takes it, and the item the detection had paired goes back to deleted
    or new. On a detected move's own dialog, its other item reads "Found by Changes": picking it records that move.
    The official client offers them too: its search runs the detection again, from scratch, around the item.
  - An item deleted inside a folder the detection moved isn't offered: `cm status` lists it at the folder's new path
    (`src/Archive/Old2.cs` for `src/Retired` → `src/Archive`), where nothing is loaded, so neither `cm ls` nor
    `cm move` finds it; the folder's move is the one to pick.
- **How alike each file is** (`api.pendingChanges.moveSimilarities`, `main/workspace/moveSimilarity.ts`): as `cm`'s
  own move detection measures it (`FileChangesMatcher` and `FileDiff.GetChangesPerUnit` in `cm`'s sources), so a file
  the detection would pair at 30% reads 30% here, the same measure the official client's Search matches shows.
  - Which kind each file is: a deleted file's is `cm`'s own revision type (`txt`, `bin`: its file type rules and
    content set it), from one `cm ls` of every deleted path (`deletedFilesArgs`), with its loaded revision, repository
    and size. A new file has no revision, so its start tells (`looksBinary`: a NUL byte; UTF-16 text reads as binary).
    Changes can't tell either: `cm status --machinereadable` names no file's kind and no deleted file's size.
  - Text with text: 1 less the lines a line diff adds and removes (Myers' D) per line of the deleted file, whitespace
    and line ends ignored (`bIgnoreEolAndWhitespaces`), never below 0.
  - Binary with binary of the same extension, whatever its case: by size alone, 1 less how far the sizes are apart per
    byte of the deleted file (`bBinMatchingOnlySameExtension`). No binary file is read, on either side.
  - Any other pair `cm` doesn't pair (`notPairable`), and the dialog leaves it out; when that leaves none, it says so
    and hides the slider. A text file past `MAX_SCORED_TEXT_BYTES`, one that can't be read, or a pair whose diff would
    take more than `MAX_DIFF_WORK` isn't measured (`notMeasured`): its row shows a dash, last. What couldn't be read is
    warned in the main process's console (`[search matches]`); a failed measure says so in the dialog.
  - Folders aren't measured: `cm` measures a folder by its entries once their files are paired, which a pick by hand
    isn't. Their dialog has no slider.
  - What it costs: one `cm ls` of the deleted paths, then only the deleted text files under the cap read by revision
    (`revid:N@repo`), asked together so `RevisionCat` batches them per repository (an xlinked one apart): four at a
    time in a quick `cm cat`, one after another while at most `MAX_QUICK_BACKLOG` wait, in processes of their own past
    that. A path `cm ls` can't find fails it, its message in the records it streams, never in the error: the paths
    are narrowed down in halves (`listNarrowingDown`), about two `cm ls` per halving for each path it can't find, and
    when both halves of the first split fail, the listing itself failed, as `RevisionCat` decides. The new files are
    read from disk, 16 at a time, each path checked to be inside the workspace (`workspaceFileOf`): the window isn't
    trusted.
  - Measured once as the dialog opens (`moveSimilaritiesQuery`): the slider, "Minimum similarity" (`PercentSlider`,
    as Settings' own), filters what was measured and runs nothing. The candidates are fixed, so no refresh reaches it:
    its key is an area no refresh scope names (`moveSimilaritiesKey`), and its `IMMUTABLE_QUERY` meta keeps it from the
    refreshes of the whole workspace (the Refresh button, a loaded changeset that moved). It starts at 80%, as the
    official client's does; a file the detection found too unlike shows once it's lowered (the empty list says so).
  - Unrelated files cost no diff: one side holding lines the other lacks bounds the changes from below
    (`changesAtLeast`), and past the deleted file's lines it reads 0. Every diff stops at the deleted file's lines and
    at `MAX_DIFF_WORK`, and the main process yields between pairs: a diff runs in one go, answering no other call.
- **What it records** (`api.pendingChanges.recordMove`): one `cm move <deleted> <new>` in a pooled shell. With the
  source missing from disk and the destination there, `cm` only records the move and keeps the new item's content
  (`CH+MV` for a changed file); nothing on disk changes. It refreshes the workspace's views and leaves the locks alone
  (`isAffectedByRecordedMove`). There is no unpairing: undoing the move is undoing any moved, changed item, which puts
  the deleted item back as it was and drops the new item with its content (the Undo dialog's backup shelve keeps it).
- `scripts/sandboxes/moves.sh` leaves a file and a folder of each side to pair (`src/lib/Rewritten.cs` and
  `src/app/Rewrote.cs`, `src/legacy` and `src/modern`). `scripts/sandboxes/move-matches.sh` leaves hundreds of new
  files at known similarities (each named for its percentage) to five deleted classes and two deleted binary files,
  and, the other way round, a new class and a new texture with dozens of deleted versions at known similarities
  (`src/Gameplay/WeaponSystem.cs`, `art/Textures/Weapon.png`), with unrelated files, a log too large to measure, a
  `.psd` that isn't pairable, and a pairing the detection gets wrong (`src/Legacy/Arsenal/Weapon.cs` paired with
  `Gun.cs` at 40% where it became `Rifle.cs` at 30%). With "Detect moved and renamed files" on, most of its deleted
  files are paired, and offered so; turn it off to see each on its own.

## Recent comments are per repository

The check-in's Recent comments menu offers the comments checked in to the workspace's repository, from any of its
workspaces, never another repository's: a comment often names what only makes sense where it was written (`cs:4207`,
`br:/main/task`, a change request applied). They're kept in the settings by the repository's GUID
(`recentCommentsByRepository`; ARCHITECTURE.md "Settings survive renames"), so every workspace of a repository shares
them and a rename made anywhere keeps them, the newest first, `MAX_RECENT_COMMENTS` each. The GUID is read as the
menu first opens (`recentCommentsOffer` shows its button while any comment is kept, anywhere, and the menu says
"Loading…" meanwhile, that they couldn't be loaded, or that the repository has none, so an open menu never vanishes;
`recentCommentsMenuItems`), not as Changes shows; a check-in
puts its comment first (`rememberComment` in `checkinOperations`, the repository read from the workspace's info
Changes already has). The main process applies it to what it holds (`settings.rememberRecentComment`,
`SettingsStore.rememberRecentComment`, `withRecentComment`), as it does the recent workspaces and branches: a window
replacing the whole list from its own copy would drop what another window just checked in. Only the `MAX_RECENT_COMMENT_REPOSITORIES` repositories checked in to last
keep theirs, so the settings don't grow with every repository ever used.

The comments kept before they were per repository (`recentComments`) can't be told apart by repository: they're offered
to every repository with no list of its own yet, until its first check-in starts one (`recentCommentsFor`), and are
never written again.
