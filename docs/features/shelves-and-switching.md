# Shelves and switching

How pending changes survive switches, updates and shelving, and how two people share a branch
(`main/workspace`, `features/leftChanges`, `features/shelves`, `app/shell/workspaceOperations.ts`).

## Switching with pending changes

`cm switch` only ever runs on a clean workspace (`main/workspace/switchWithChanges.ts`), whatever client.conf's
`PendingChangesOnSwitchAction` says. The renderer's single entry point is `switchWorkspace`
(`app/shell/workspaceOperations.ts`): preflight, then ask (or follow the setting) whether to leave the changes or
bring them along (or, asked, undo them: below). What the pending changes allow is one rule for the preflight and the
switch (`switchApproach`): nothing pending switches as is, checkouts without edits are undone without asking, an
unfinished merge is refused, and anything else is shelved, unless the user chose to undo it. The main process then
shelves them with the official automatic-shelve comment (`createAutomaticShelve`), checks the shelve holds them all
(`createVerifiedShelve`), records it in the settings (`switchShelves`, built by `newShelveRecord`), undoes, moves
added files aside (`moveNewItemsAside`, until the shelve brings them back: `putBack`, which never overwrites another
item that took a file's place meanwhile; that file stays in the app's data folder and the window says so, naming it,
with a way to reveal it: `filesKeptAside`, `noteKeptAside`), switches, and merges the shelve on the target (bring,
`applyShelveCleanly`). Stopping is honoured only until the changes are shelved. A switch that landed but couldn't
write some files counts as done, and names them (docs/features/incoming.md "Files an update couldn't write"). The switch
back of a rollback doesn't: a file it can't write keeps the target's content until the next update brings it. Failures put the changes back
(`rollBackSwitch`), switching back first if the switch moved the workspace halfway; when that isn't possible the error
says which shelve holds them and where to restore them. Every flow that shelves changes out of the workspace (switch,
shelve away, update, loading an xlink's files: docs/features/xlinks.md) puts them back the same way
(`putBackAfterFailure`). Left shelves (the app's and the official client's) are offered again by the "Welcome back"
banner in Changes (`features/leftChanges`), or restored automatically on arrival when they apply cleanly
(`restoreOnArrival`). Changes still waiting to be brought (conflicts
left for the merge view) are offered on the target, and as left ones on the source if the user goes back instead.

The target can be the workspace's own branch: downloading the whole branch does so (`downloadWholeBranch`), and so does
an update `cm` won't run over pending changes, past a read-only xlink it moves (`updateBringingChanges`,
docs/features/incoming.md "A read-only xlink the update moves"): `cm switch` takes the workspace to the head.

A record survives renames made anywhere, in this app, another client or `cm` (ARCHITECTURE.md "Settings survive
renames"). It is the workspace's by its GUID, and what a rename changed is written back to it as `find` sees it
(`followingRenames`, `withShelve`), so records stored before keep working and learn what they lack.

- **What it waits on**: a branch by its object id (`source.objectRef`, `br:37`, which the automatic shelve's comment
  names too); a target learns its id the first time the workspace is seen on it. Ids are compared whenever both are
  known, so a branch that took the name of the one the changes were left on is never taken for it; the spec decides
  only while an id is unknown, and an id held is never replaced. Where the workspace is, by id, comes free: a changeset
  is its own number, a branch is the one the window already read (`workspaceSpot`, `LeftChangesApi.find`'s `branch`)
  or, on arrival from a switch, one a list read lately under the workspace's branch name (`BranchNamesCache.knownName`).
  Ids are per repository, so those names go when the workspace's header names another repository than before
  (`tellingRepositoryChanges`), and a list read under way then keeps none (`readStarts`).
- **How its shelve is found**: by the shelve's GUID (`shelveGuid`), learned the first time `cm find shelve` lists it,
  whatever the repository is called now (`shelveOf`); until then by its number, in the repository the record names
  only. A number and an automatic comment alike in another repository are no sign of the same shelve: numbers and
  branch ids start low in every repository, and taking one would put a record's moved-aside files and changelists into
  another repository's workspace and delete that repository's shelve.
- **The limits**: neither `cm status --header` nor `cm getworkspacefrompath` prints a branch's id, so `hasOwnWaiting`
  reads no server data and, when no list read a renamed branch lately, leaves the changes to the "Welcome back" banner
  instead of restoring them on arrival. It compares a record's repository by name until its shelve's GUID is known,
  since no rename could have been followed for it before. A record whose repository was renamed before its shelve's
  GUID was learned finds its shelve no more: the banner still offers the shelve, as changes another app left, without
  putting back the files the switch moved aside or the changelists.

Both places that ask what happens to the pending changes, the switch's question (`SwitchWithChangesDialog`,
`planSwitch` with the `switch` flow, which prefers leaving them) and the new-branch dialog (`CreateBranchDialog`, the
`newBranch` flow, which prefers bringing them), offer the same three options (`PendingChangesChoice`), notes
(`PendingChangesNotes`) and "Go to Changes" (`GoToChangesButton`). The third option undoes the changes
(`SwitchChangesAction` `discard`). It is never preselected nor a setting (`PendingChangesOnSwitch` is leave or bring),
its button reads "Undo & switch" or "Create & undo changes" in red (`switchButton`, `createBranchButton`), and the
notes follow it (`switchNotes`: nothing is shelved, locks are released). The main process undoes the changes as Undo
in Changes does (added files stay, private) and switches, shelving nothing (`discardChanges`). With no shelve, a
failure can't put anything back: the error says some changes may be undone already and nothing was switched, or that
they were undone and the switch didn't finish. "Go to Changes", on the left of the footer, closes the dialog, doing
nothing, and opens Changes: in the switch's question also when a merge blocks the switch, in the new-branch dialog
only while it asks (`newBranchSwitch`, which decides what that dialog shows about switching). The new-branch dialog
says where the branch starts in its header ("Starts at …"); with several starting points, "Start from" at its top
right (`StartingPointPicker`, the dialog's `headerAction`), which names the chosen one shortly ("Start from: main",
`chosenStartingPoint`), opens them as explained cards in a popover, so the body reads the same with one starting point
or several.

### A partial workspace

A partial workspace (its kind read by `kindOf`, from `cm getworkspacefrompath`, a local read) is updated, switched
and checked in with `cm partial`: `updateCommand`, `switchCommand` (`cm/updateArgs.ts`) and `checkinArgs` choose the
command by kind, everywhere the app updates, switches or checks in (Incoming, the switch with its pending changes,
the update that shelves blocking changes, Changes, merges). Standard and dynamic workspaces keep `cm update`,
`cm switch` and `cm checkin`. `cm partial update` skips the files that conflict with local changes and updates the
rest, rather than stopping. `cm partial switch` takes a branch or a changeset of the workspace's own repository, and
updates only what the workspace loads (its `--configure` takes only a branch, which the app never passes). So
`switchWithChanges` refuses any other target before touching anything (`partialSwitchDisabledReason`, one reason per
kind of target, each worded by `partialRefusal`): a label, a shelve, or anything of another repository. Each refusal
ends with the way out: download the whole branch first, which makes the workspace standard (partial-workspaces.md,
"Making a partial workspace standard"). That is offered only on a branch, so a workspace on a changeset is told to
switch to a branch first.

`cm shelveset create` names the shelves it made in a sentence of `cm`'s language, a shelve a line: "Created shelve
sh:2@lib@local (mount:'/Packages/Engine')", then "sh:3@game@local (mount:'/')". Changes inside a writable xlink get a
shelve of their own, which a switch can't bring back yet: it deletes every shelve and says to check them in first
(`XLINK_CHANGES`). `parseCreatedShelves` finds each shelve by the `(mount:'…')` after it, whatever the language.

A partial workspace refuses `cm shelveset create` ("The workspace is in Gluon format"), so every shelve made in one
(Shelve in Changes, and the shelves the switch and the update make) uses `cm partial shelveset create --applychanged`
(`shelveCreateArgs`). It has no `--dependencies`: it takes each path with everything under it. It names the shelves
it made in a sentence of `cm`'s language ("Created shelve …", "Creado shelve …") unless given `--machinereadable`:
then they follow the items on one line, the same in every language, `SHELVE sh:12@repo@server (mount:'/'),`, one
more after each comma when xlinked changes get their own (`parseCreatedShelves`). Nor can a partial workspace merge,
so a shelve comes back with `cm partial shelveset apply` (`applyShelveCleanly`), which has no preview and waits for
the merge tool on a conflict: it runs only on a workspace with no pending changes whose loaded items are the
revisions the shelve started from (`countEntriesNeedingMerge`). Otherwise the changes stay on the shelve, and a
switch's toast says to download the whole branch first, or apply it in a standard workspace, instead of offering the
merge page (`mergesHere` on
`bringPending`), which refuses a partial workspace (`conflictRepositories`); so do Apply shelve and restoring left
changes (`workspaceTakesMerges`).

`cm status` reports changeset -1 for a partial workspace, whatever it's on (`WorkspaceStatus.partial`), and the
app reads what it has loaded from the selector (`loadedChangesetOf`; any other number below zero stays unexpected
output):

- **On a branch**, it has no one changeset: each folder may be at another changeset of the branch (`cm partial
  update` of one path). Incoming lists the items the branch head changes rather than changesets
  (docs/features/incoming.md "A partial workspace"), and no branch is made from the workspace's changeset.
- **On a changeset**, as a switch to a changeset or the official Gluon client leaves one, everything it loads is at that changeset:
  `loadedChangeset` is its number, which the picker shows and everything keyed on it works from as on a standard
  workspace's (a new branch from the workspace, the Branch Explorer's starting point, `downloadTreePoint`).
- **On a label**, the label's changeset holds it, but `cm` doesn't print it: no changeset, as on a branch.

Off a branch, Choose what to download isn't offered (`choosesDownloads`).

Off a branch nothing comes in. Whatever it's on, a merge into a partial workspace is refused (`loadedTree`,
`noLoadedTreeMessage`).

A code review brings the reviewer its code through the same flows (`reviewedCodeAction`, in the review's menu and its
page's header): "Switch to this branch" or "Switch to this changeset" is the branch's or changeset's own switch, and
"Apply to workspace" applies the shelve as Changes applies someone else's (below), keeping it. It stays in its place,
disabled, where the workspace already is (on the branch, or switched to that changeset or shelve; on a branch with
that changeset loaded it isn't, as switching leaves the branch), and isn't offered where the target isn't named: a
deleted branch, or a branch review in the palette (docs/architecture/renderer.md "Menus"). Reviews are read in the workspace's
repository, so none is ever on another.

## A workspace on a shelve

`cm` keeps shelves as changesets numbered below zero: a workspace switched to shelve 3 reports changeset -3 in
`cm status`, and `cm ls` lists its revisions as changeset -3 on branch `id:-1`. The app reads that as no changeset
(`WorkspaceInfo.loadedChangeset: null`, the selector naming the shelve; `TreeItem.changeset: null` with `shelveId`), and
any other number below zero as unexpected output (`loadedChangesetOf`), so no query ever starts from one. Nothing
comes in (`NothingIncoming`, no server query), the status bar shows the shelve and no changeset, the Branch Explorer
no home or pending changeset, Files names the shelve as the last change (no Annotate: `cm annotate` can't read a
shelve's revisions), and a new branch starts from /main only. `cm` checks nothing out there ("No checkout branch
found"), so the workspace takes no changes or merges.

## Shelves in Changes

Changes put aside, whoever put them there, are in one place: "N shelves" in the Changes header (`MyShelvesButton`,
⇧⌘S, "Your shelves…" in the palette), shown while the user has shelves in this repository from the last three months.

- **Shelving** (the check-in panel's Shelve mode) undoes what it shelves: `shelveAndUndo` (`main/workspace`) is the
  switch flow's first half. It shelves with the user's comment, giving cm only the paths it must (`ShelveAwayRequest`'s
  `targets`, from `checkinPathsOf`: ARCHITECTURE.md "Parsing `cm` output") while recording and undoing every change the
  shelve takes (its `paths`, the folders cm took along included), checks the shelve holds every change (`createVerifiedShelve`),
  records it as a switch shelve record with `reason: 'shelve'`, undoes the changes and moves the files they added aside;
  a failure puts them back. The toast offers Undo (apply and delete). "Keep the changes here", under the comment, is the
  other way (a plain `cm shelveset create`), asked for each time: the panel goes back to checking in after a shelve.
  The panel's shelve (`shelveFromPanel`) takes the files as they are on disk, as its check-in does
  (`checkinFromPanel`); shelved away, the changes take the draft comment along, kept here they leave it for their
  check-in.
- **A changelist at a time**: grouped by changelists, a changelist's menu (`changelistMenu`) offers "Check in this
  changelist" and "Shelve this changelist", which ready the panel rather than run (`prepareChangelistCheckin`): its
  changes checked alone, with what they need outside it (`neededWith`), and every filter cleared, "Unreviewed" too, so all of them show and go in (docs/architecture/lists.md
  "Filters": a check-in takes what the filters show), the panel in that mode (Changes holds it, `PendingChangesPanes`,
  so it is back to Check in each time Changes shows, as after choosing Shelve with the caret), its description as the
  comment unless the user wrote one (a comment another changelist's description filled counts as none; one filled from a
  description since edited counts as the user's), and the caret at the end of the summary (docs/architecture/renderer.md "Focus": a
  menu leaves the caret where its action put it). What is checked is the prepared changelist's paths
  (`PreparedChangelist` in the draft, read by `includedBy`), not exclusions: a change that appears meanwhile (an editor
  saving, a new `.meta`) stays out, and checking files by hand adds or takes them there. While it lasts, a quiet
  "Changelist ui" under the panel's button says why only its files are checked. It ends, and the files the user had left
  out before are the only ones left out again, in three ways: a successful check-in or shelve (`endPrepared`; a failed
  or canceled one keeps it, and so does one while a filter typed since hides some of its checked files, still to go
  in: `endPreparedUnlessHidden`); no pending change left in the changelist (undone, shelved away by a switch, checked in
  from outside the app: `preparedStillPending`, `currentChoice`; an added file undone stays on disk, private, but is no
  longer the changelist's), or else every change made later would stay unchecked; and checking every file with the
  list's header box while the filters hide none (`includeEverything`). The button does what it always does: one `cm
  checkin` or shelve of those paths, the empty-comment warning, "Update & check in". Running at once was dropped: it
  skipped reading the comment, which a changelist's description only suggests. "Undo N changes…" opens the Undo dialog
  on its changes. The default changelist offers the same (`PreparedChangelist`'s `name` is null, `changelistNameOf`),
  with no description to suggest and "Default changelist" under the button (`preparedChangelistNote`). Readying it
  checks what can go in of its changes but the files the user had unchecked (a `Builds/` folder: `readiedChanges`);
  readying a user changelist, filled by hand, checks all of it. Its "no pending change left" is read by the paths
  readied, not by the changelist: every new edit lands in it, so it would never end; it ends once none of the paths it
  readied (`PreparedChangelist`'s `readied`, which checking files by hand leaves alone) is pending in it. Ignored,
  cloaked and hidden changes are never readied, as they never go in and would stay pending. Private files are: one left
  checked is one the user means to add, and keeps it going until it is added or deleted, as does an added file undone,
  left private at its path. changes.md "Changelist menus" holds the whole menu.
- **The list** is one `cm find shelve` by owner and date (`useMyShelves`, `SLOW_CHANGING_QUERY`), refreshed by shelve
  operations; the count comes from it. Typing filters it, and after three letters one bounded server search by comment
  (`useShelvesSearch`, `shelvesScope`) finds older ones. A row opens the shelve's diff, which shows its comment and Apply as the page's
  primary action (`ShelveDiffActions`; only for a shelve a list already read). Apply is on the row; Apply and delete,
  code review, copy, Edit comment… and delete are behind "More actions".
- **Everyone's** shelves are the other side of "Mine | Everyone" at the top (a radio group: Tab reaches it, ← → switch;
  ⇧⌘S again in the list; "Everyone's shelves…" in the palette). Every opening starts on Mine, which the button counts,
  and reads nothing more until Everyone is picked: then one `cm find shelve` by the same date alone
  (`useEveryonesShelves`; on a large server 128 shelves in three months, 0.1 s, 60 KB), cached and refreshed like Mine's.
  `cm` can't sort shelves and `limit` keeps the oldest, so dates bound these queries, not limits: the list renders the
  newest 200 ("Newest 200 of N · filter to find others"), and the server search of everyone's goes back a year
  (limit 100 as a ceiling, "More may match" when reached). Rows name the author with their avatar ("You" for the
  user's own), and the filter matches authors in what is listed: `cm` matches owners only whole. Someone else's shelve
  is applied, shown, reviewed or copied, never described again, deleted or restored from here (nor from its diff); the
  Shelves view keeps those. "All shelves" opens it with the same scope and filter.
- **A shelve's comment** is edited in its details (Shelves view) and with "Edit comment…" in its menu: the user's own
  in Changes and a shelve's diff; any in the Shelves view and the palette, as Delete; never a shelve left by a switch
  or an update (`editsShelveComment`). The automatic comment is what marks left changes for every client
  (`AUTOMATIC_SHELVE_CONDITION`, the official client too): edited, they would become an ordinary shelve, applied
  instead of restored, and for those this app recorded the title shown comes from the record, so an edit wouldn't
  even show. `cm shelveset` has no command for it, but a shelve is a changeset numbered below zero, and
  `cm changeset editcomment cs:-<number> -commentsfile=…` edits it in place (`shelveCommentArgs`): the shelve keeps its
  number, GUID and changes; `sh:<number>` is refused. An empty comment clears it. The comment saved goes into every
  list of shelves already read (`writeListedShelveComment`), so a shelve's diff, which shows it from them
  (`useCachedShelve`), shows it at once; then the shelve lists and the top bar of a workspace on that shelve are read
  again (`isAffectedByShelveComment`).
- **Applying** (`shelves.apply`, `LeftChangesFinder.apply`) merges from `sh:N` at once when nothing conflicts, without
  leaving Changes; only conflicts open the merge view (whose `deleteShelve` finishes the same way). `cm` refuses to merge
  into a workspace with pending changes (unless client.conf's `MergeWithPendingChanges`), so the app offers to shelve
  them away first ("Set aside to apply shelve N"). A recorded shelve of this workspace gets its moved-aside files and
  changelists back; files are detached from the shelve's revisions (`detachReplacedFiles`), kept or deleted, so their
  diffs show the changes. The shelve stays unless deleted.
- **Left changes** (a switch or an update put them aside) are rows too, named "Left on /main/task", with Restore
  (apply, then delete) as in "Welcome back": the banner stays the prompt on the branch they were left on, and shelves
  shelved away (`reason: 'shelve'`) are never offered there nor restored on arrival.

## Two developers on one branch

- `cm` rejects every checkin once the branch head moved ("A merge is needed from changeset…"), even without overlapping
  files. `checkinChanges` recognizes it (`checkinRejection`) and asks (`CheckinRejectedDialog`): when what came in touches
  none of the files and needs no merge, it updates (the guarded update) and checks in again with the same files and comment;
  otherwise it leads to Incoming, and Changes offers to check in once the workspace updated past the rejection.
- When the incoming check already knows the branch moved on (and names who checked in), the button reads "Update & check
  in" and takes the same path up front (`updateFirst`): no overlap updates and checks in without asking; overlap asks.
- An update stopped by colliding local changes (`--dontmerge`) shows a toast leading to Incoming (`explainUpdateConflicts`).
- Files changed both locally and on the branch update with the user's merge (`updateWithMerge`): their local versions
  are saved outside the workspace (`saveLocalVersions`, kept afterwards), undone, updated, then written as decided and
  checked out again where they were. If undoing or updating fails, the local versions go back as they were, checkouts
  included (`putLocalVersionsBack`).
- Local changes to files the branch deleted or moved block the update (`findUpdateBlockers`). `shelveBlockedAndUpdate`
  shelves just those files as a switch shelve record (`reason: 'update'`), undoes them and updates, merging the files
  it already read as colliding (`updateMergingConflicts`: what came in is read once); the "Welcome back" banner offers
  them back.

