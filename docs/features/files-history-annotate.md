# Files, history and annotate

The Files view, Browse repository, a file's history and annotations (`features/files`, `features/history`,
`features/annotate`).

## Files

The tree keeps its width (400 px at first; on a narrow window it gives way first, keeping 480 px for the
diff: `FILE_TREE_WIDTH`) and shows names only, with Modified once it's wider than 420 px. Widened (up to 1400 px,
or the whole view with the details hidden), it shows Size, Type, Status, Changeset, Branch and Created by, in that
order as it grows (each column's `hideBelow` in `FileTreeTable`); the comment is the selected item's, above its diff.
A changed file's size and date are on disk; Type names a file by its extension ("PNG file"); Status leaves an
unchanged item's cell empty, so the few that changed stand out, though its filter offers Unchanged (`fileColumns`).
A repository's tree has no Status (`fileTreeColumnsShown`). Each column filters from its title
(docs/architecture/lists.md "Column filters"), the name by its first letter; folders not yet unfolded stay while
filtering, as they may hold a match (`FILE_TREE_FILTER`). A file shows one diff, the most telling for its status
(`itemComparison`), its toolbar saying what it compares: a pending change against the loaded revision as in Changes
("Your changes · vs cs:12": editable, discards), an up-to-date file's last change against its parent revision (the
listing names it, as History's `parentRevision` finds first: "Last change · cs:12 on /main by Ana · 2 days ago ·
comment"), a file with no revision whole against nothing ("New file", "Private file"). A last change of a file the
workspace holds unchanged reads its revision from the disk, as History does the workspace's revision (docs/architecture/running-cm.md
"Server budget", "Revisions on disk"): only the revision before it is downloaded, unless the workspace holds that one too. "Diff | Annotate" before it,
History's switch (`FileViewSwitch`; ⌘T in Files, the menu's Annotate; elsewhere Annotate opens the history; only
where there is something to annotate) shows the file annotated instead, with what is annotated in place of the
description (kept as the selection moves), its revision by id in its repository (`itemRevision`), or
as on disk while it has changes. Annotate and Show changes show the details panel if it was hidden, annotated when
asked with the panel hidden (`showFileView`, `fileViewForAnnotateCommand`): what they change is never out of sight.
A folder shows what it holds and its last change. The diff and `cm` lookups wait for
the selection to settle (`useSettledValue`, without remounting); revisions are cached immutable. F6 moves the keys
into the diff to scroll it, F6 or Esc back to the tree, which keeps `MAIN_FOCUS`. Every folder listing of the
workspace is one query (`directoryListingQuery`), shared by the tree, Go to file's actions, Paste and the name checks.
Browse repository shows its tree the same way, every item as its revision (with a search of its whole tree above it); a
changeset's tree never changes, so each of its folders is read once (`repositoryListingQuery`, immutable). That tree
(`RepositoryTree`) is also the Files view of a repository explored without a workspace, at a branch's latest
changeset (docs/features/explore-repository.md "Files").

## Finding a file

This is a workspace's Files; a repository explored without a workspace, and Browse repository, search the server's
tree instead (docs/features/explore-repository.md). One way to find a file, Go to file (⌘P anywhere; in Files also ⌘F or Ctrl+F, where the legacy
client finds files, and / from the tree: `goToFile`, its command running ⌘P and the view the rest, `alternativeKeys`;
the header's search button): a fuzzy search (`fuzzyIndex`)
over every path on disk (`useWorkspacePaths`, read once, no `cm`), its results as the tree's rows. The one picked is
revealed in the tree, its folders expanded, and selected with its diff. A reveal (Go to file, the palette's Show in
Files, a new, renamed or moved item) is taken once, by the Files view of the workspace it was asked in
(`revealRequestIn`). The view has no find field of its own:
Go to file is the one way to find a file.

## History

A file's history (`features/history`) reads like the other lists beside a file: its revisions and moves
on the left (`HistoryList`, two lines a row: avatar and comment, then cs:N · branch · author · date; moves in
italics; the workspace's revision with the house, which `cm ls` reads from the workspace alongside `cm history`),
as wide as it was left (`detailsPaneStore`, `historyList`), and the selected one on the right: a header of its
changeset (`RevisionHeader`: comment, author · date · cs:N to copy · branch chip, Changeset diff, Show in Branch
Explorer, the row's menu behind "More actions") over one pane (`RevisionPane`) that shows it as a Diff against the revision it was
made from (`parentRevision`) or annotated, switched with "Diff | Annotate" (⇧⌘T), remembered (`revisionView`).
A history opens on the revision asked for (`select`: by changeset, or by revision id wherever the file was then),
else the newest (`initialHistoryRow`). Every "Annotate" but the Files view's opens it with `view: 'annotate'`
(`annotatedHistory`: Changes, the palette, a diff's file at the revision the diff shows, a row's "Annotate this
revision" in place), on the workspace's revision unless it names one; only a view picked in the page is remembered for the next histories.
Two selected revisions are compared with each other (`comparedRevisions`). The header follows the selection at once; the pane waits for
it to settle (`useSettledValue`), and every revision's contents and annotation are cached as immutable. The list
keeps the keyboard; ⌘E goes into the pane and Esc back.
A changeset comment may hold a control character, which `cm history --xml` can't print: the history is read as records
(docs/architecture/cm-output.md "`cm history` is read as records"), and `scripts/sandboxes/control-characters.sh` builds
such comments.

## Annotate

`features/annotate` is shared (the history's pane and the Files view's) through `FileViewSwitch`
("Diff | Annotate", first in the diff's or the annotation's toolbar, taking the focus back when switching
replaces it, so ← → keep switching) and `AnnotationPane`
(`path`, the `revision` to annotate or the workspace's, a `leading` toolbar slot, and `history` where a history list
is beside it, with the file's revisions for walking back). Lines are read in blocks, runs of lines
from one changeset (`annotationBlocks`): the gutter labels each once (avatar, comment, changeset, date, "Annotate
before this change", beside a history), the label sticking to the top while the rest of its block is in view; an age strip in five
shades of the accent (`annotationAge`, ranked by date among the file's changesets, `--annotate-age-*`) runs down
each block, and a hairline across gutter and code marks where the next starts (`AnnotationRules`, drawn in the
same scrolled content, so nothing drifts). Hovering a block marks its row only; clicking its cell picks it, as ⌥↓ ⌥↑
do, and a faint tint fades over every line of its changeset when it has other blocks to find (clicking it again or
Esc lets go, before Esc leaves the pane). Its avatar and comment (the text, not the room after it) open a card
(`AnnotationCard`: the whole comment, Open changeset, Annotate before, Show in history, and a hint of how to find the
changeset's other blocks) and pick the block and pin it when clicked. Only the changeset number leads away (a link): beside a history it
(or Enter) selects the block's revision there, in Files it opens the file's history on that revision, as Show in
history does; the rest of the cell only picks. Walking back selects the revision before, with Back (the trail `useHistorySelection` keeps; picking in the list starts it over). ⌥↓ ⌥↑ walk the blocks (with ⇧, those of the same changeset), Space opens the card. The gutter, the rules
and Pierre's code render only the lines in view, at one pinned line height (`annotationLayout`); the code highlights as a
read-only diff does (`syntaxHighlighting`). A pinned revision's annotation is cached as immutable, the workspace's
follows its edits (`isImmutableAnnotation`). A line too long to draw is cut, not wrapped, and one past 1,000 characters shows cut with Pierre's
"Show full line" button: diff.md "Long lines". A long line shown whole scrolls sideways, the code alone, beside the gutter, with a scrollbar at the bottom of the view (`PaneScrollbars`, diff.md).
Under its toolbar the pane shows a spinner while it annotates, why it couldn't, the code, or "Empty file" for a file
with no line to annotate, never an empty box (`annotationBodyOf`).

Its line numbers select lines for "Copy link" as a diff's do (diff.md "Lines for links"). A history opened annotated on
a file's lines (`focusLines`, a link's) scrolls to them and selects them (`scrollTopShowingLine`), until another
revision is selected or the view switches (`useFocusUntilMoved`). Browse repository opened on an item (`focusPath`)
opens its folders and selects it; on a file's lines, it shows the file annotated (its whole content, where a diff of
its last change may fold the lines away), scrolled to them (`browseOpening`). That "Diff | Annotate" is the page's own
(`fileViewChoice`): the Files view keeps the one the user picked.

## Moving items (cut and paste)

⌘X (Ctrl+X) cuts the selected items (`cutItemsStore`: only the outermost, never the root),
ghosted with a hint in the header; cutting again replaces them, and they stay cut across views until pasted, Esc
(never one a menu, dialog or field took) or another workspace. ⌘V moves them into the selected folder or the
selected file's (`pastePlan`, pure): never into themselves, a private folder (controlled items) or onto a name the
folder has in any case (those stay, after asking); items already there are left. `explorer.moveItems` runs it as one
operation, a `cm move` per controlled item and a rename on disk per private one, refusing any existing target
(`cm move` onto a folder moves inside it); then the moved items are selected, with Undo.

## Items renamed outside the app

`cm ls` lists a file or folder renamed on disk outside the app (`locallyMoved`) twice: at its old path, as the
controlled item it was, though nothing is there, and at its new path as private, with everything inside a renamed
folder. Files shows it once, at its new path, with the revision it was loaded from (`withLocalMoves`,
`features/files/localMoves.ts`): the old path's row goes, and the new path's takes that revision and keeps where the
tree holds it (`TreeItem.loadedPath`). The revision is found in the old folder's listing, so Files lists that folder
too while the new one is shown (`directoriesHoldingMoved`); until it is read, the item shows as private. That costs one
`cm ls` more for each such old folder, only while a folder holding a moved item is shown: what `cm status` reads holds
no revision. `cm` takes neither path for such an item until the move is recorded, so its history is read by its
revision (`historyPageOf`), Delete removes it at `loadedPath`, and what `cm` runs on its path (Annotate, Check out,
Set type, Rename, Permissions, Cut) is off for it (`isAtItsPath`); Undo and Check in act on the move, which `cm`
records at the new path.

## Deleting items

Delete… (the menu, the Delete key) runs `deleteItems`: private items go to the trash after one question
(`deletePrivateFiles`), controlled ones are removed with `cm remove` after another (`deleteQuestion`). That question
offers Delete from disk, the default, and Keep on disk (`cm remove --nodisk`), which records the delete and leaves the
items on disk as private items. An item renamed outside the app is removed at its `loadedPath`, which `cm` records as
a delete and leaves the item on disk, then sent to the trash unless kept on disk. Trashing runs after `cm remove`, so a
failed remove leaves the item on disk; a failed trash leaves the delete recorded and the item private, ready to delete
again.

## Checking in

Check in… (the menu; the palette's "Check in selected items…") checks in only the selected items, without leaving
Files: a new file is added and checked in on its own, the rest of Changes left pending. What it takes is
`filesCheckinChanges` (pure): each item's own change (a private one even when the Changes filter hides private
items), every controlled change inside a selected controlled folder, everything inside a selected private folder,
and what those need (`neededWith`: the new folder above a new file, the rest of a merge); never ignored, cloaked or
hidden items. The menu offers it only when that is something (`fileMenuTargets`' `checkinable`). `checkinItems`
asks for the comment (`askForCheckinComment` in `CheckinCommentDialog`; an empty one is confirmed when the setting
says so), then checks in as the Changes panel does, through the same `checkinConfirmed`: the files as they are on
disk, a pile of private files and the changes a folder takes along asked about (`checkinConfirmations`), an update
offered when the branch moved on. The success card tells it only when nothing stays pending, compared by path
(`successCardTellsCheckin`: a private file Changes never listed doesn't count for one that stays); otherwise a toast
does. It leaves the Changes panel's draft comment and its prepared changelist as they were: they belong to the
panel's own check-in.
