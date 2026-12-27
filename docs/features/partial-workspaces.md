# Partial workspaces

A partial workspace downloads only the folders and files the user chooses; everything else stays on the server. How
the app tells a workspace's kind (`WorkspaceKind`, `workspaceKindsReader`) and shows it (`WorkspaceKindChip`,
`WorkspaceKindBadge`) is in docs/architecture/running-cm.md ("Home") and main-process.md ("Windows"). This doc
holds how a partial workspace is created, how a standard one
becomes partial and a partial one standard again, how the user chooses what it downloads, and how it stays partial.

Sandboxes: `scripts/sandboxes/partial-operations.sh` (a partial workspace to update, switch and check in) and
`workspace-kinds.sh` (a standard, a partial and, on Windows, a dynamic workspace of one repository: the chips that
tell them apart), and `folder-picker.sh` (more folders and files than the chooser shows at once, with names a search
finds in many folders, to pick from in New workspace and Choose what to download).

## Creating one

The New workspace dialog asks "What to download": **The whole branch** (standard, the default) or **Only the folders
I pick** (partial). The choice is folded under a line that names what's chosen (`downloadSummary`), as most people take
the whole branch and a newcomer's first dialog should ask only which repository and where. Each card says when to choose it (`downloadCards` in `newWorkspaceForm.ts`), since the app has one
window for both kinds where the official client had a separate app for partial workspaces: the whole branch switches
and merges freely; picked folders download less and update file by file, but `cm` refuses to merge into a partial
workspace and switches it only to branches and changesets of its repository. The folders card calls itself a partial
workspace, the name the workspace's chip and every later message use. Opened, the cards show before a repository is named too; picking
folders is greyed for a new repository, which holds nothing to pick (`partialAllowed`). The kind chosen stays partial
meanwhile (`kindChosen`): the dialog shows the whole branch, and naming an existing repository brings the folders back
without the user picking them again. Choosing a card sets the kind
(`kindForDownloads`); picking folders greys the dynamic checkbox (`dynamicDisabled`, ticked with `toggledKind`), since
a dynamic workspace has the whole branch.

With the folders chosen, for an existing repository (`picksFolders`), the primary button reads **Next: pick folders**
(`firstPageButton`) and moves the same dialog to a second page: the tree of /main, where `cm workspace create` puts
every new workspace, with **Back**, **Cancel** and **Create workspace**. Nothing is created until that last click, so
Cancel or Back leaves nothing on disk or on the server. Back returns to the first page as it was, and going forward
again keeps what was ticked and open (`FolderPicks`, `picksFor`), unless another repository was named meanwhile. The
page keeps the first page's height (`pickPageHeight`), so the dialog doesn't jump. Its tree starts with nothing ticked,
since a new workspace holds nothing (`pickTreeOf`); Create workspace waits until something is (`canCreatePicked`).
Under the tree, how much is picked (`pickSummary`) and one toggle: **Select all**, which becomes **Clear** once anything
is ticked (`bulkPick`). A repository that holds nothing yet has nothing to pick, and the page says to go back for the
whole branch (`EMPTY_REPOSITORY_NOTE`). The page is the same chooser as Choose what to download (`DownloadPicker`,
"Choosing what to download"), Download pills included: each pick shows what Create workspace downloads, a folder
ticked whole on its own row only, and Remove never shows. Its decisions are in `pickFolders.ts`.

The page reads the tree with no workspace, as a repository explored without one does (ARCHITECTURE.md "Places"): one
`cm ls /<folder> --tree=br:/main@<repository>` per folder as it opens (`useNewWorkspaceFolders`, `useFolderListings`,
`repositoryListingQuery`), run outside every workspace. Opening the page costs one command, the root's. Its search
reads the branch's head (`cm find branch`) only once something is typed, then lists the tree as every repository search
does, and shows what it found as Choose what to download does ("Choosing what to download").

The choice can change later both ways: a standard workspace becomes partial by choosing what it downloads ("Making a
standard workspace partial"), and a partial one standard again by downloading the whole branch ("Making a partial
workspace standard").

Create workspace runs `workspaces.createPartial` as one operation with its progress card and Cancel
(`createPartialWorkspace`): `cm workspace create`, in a pooled shell, then one `cm partial configure +/<path> …` in
the new workspace, through `execute()` since it downloads (`partialConfigureCommand`, every rule a download), its
progress card showing what is downloaded.
The first `cm partial configure` of a regular workspace makes it partial, so no other command marks it. Then the
workspace list is read, as after any create: three commands in all. The dialog stays open meanwhile, its button
waiting, and the workspace opens only once its files are there. Its Cancel and Esc are off while it creates
(`canClose`), as closing it wouldn't stop the create; the progress card's Cancel stops the download, and the workspace
is deleted. `createPartial` refuses a request with nothing to download before running anything, and one stopped while
`cm workspace create` runs deletes the workspace without downloading. What each primary button does is decided in
`newWorkspaceStep`.

If the download fails or is stopped, the workspace is deleted, and its folder if `createPartial` made it
(`discardNew`): left behind, it would be a standard workspace with nothing downloaded (`cm` refuses the whole configure
and leaves it as created) whose name and folder stop the user creating it again. The operation's toast says why, and
the dialog stays on the folder page with everything as it was, to try again. A standard workspace's failed update, by
contrast, leaves it created and open: it has the whole branch to fetch again with Update, while a partial one's
choice would be lost. Rejected alternatives:

- **A plain `cm update`** after creating it: it downloads everything and the workspace is standard.
- **`cm partial update --silent`** with no paths to mark it partial, then the picks: a command more, and the workspace
  opened empty, asking what to download in another dialog that left an empty partial workspace when canceled.
- **`cm partial configure -/`** to mark it partial: `cm` refuses it on an empty repository.
- **Opening the workspace first** and downloading in its window, as a standard workspace updates: a failed download
  would have to delete the workspace the window shows.

## Choosing what to download

**Choose what to download…** opens `ChooseDownloadsDialog`. It's offered on a partial workspace, and on a standard
one on a branch (`choosesDownloads`, "Making a standard workspace partial"):

- the current workspace pill's menu (`currentWorkspaceMenu`, a right-click on the top bar's workspace, the `chooseDownloads` action);
- the command palette (`useWorkspaceCommands`);
- Files: a button in its header, labeled rather than an icon so it can't be missed, only in a partial workspace
  (`showsChooseDownloadsButton`): there choosing folders is everyday work, while in a standard one it makes the
  workspace partial, a rare step kept in the menu and the palette as **Download the whole branch…** is in a partial
  one; and its empty state, which says nothing is downloaded yet while the workspace holds nothing
  (`showsNothingDownloaded`);
- a file or folder's menu in Files, which opens the dialog with that item selected and the folders above it open
  (`openChooseDownloads`'s `initialPath`, `revealedDownload`). Like the header button, only in a partial workspace;
  nor on a private or added item (`choosesDownloadsFor`): the dialog lists only what the server's tree holds. An
  xlink and the items under it are offered it, since the dialog opens xlinks like folders.

The dialog shows the repository's tree at the workspace's changeset, a folder at a time as it opens (the same listing
Browse repository reads, `repositoryListingQuery`), with a checkbox per item. A partial workspace on a branch loaded no
one changeset (`cm` reports none), so there it shows the branch's head, which its updates follow (`downloadTreePoint`);
unlike a changeset's, that listing is read again on a refresh. A workspace on a shelve has no tree to list.

What the workspace has loaded comes from one `cm ls` records read per folder (`workspaces.loadedIn`, `loadedItemsArgs`,
`readLoadedItem`), local: only the root and the open folders the workspace holds anything of (`foldersToReadLoaded`),
since `cm ls` can't list a folder that isn't loaded. A folder counts as loaded when anything below it is, as `cm`
counts it.

Its decisions are pure and tested:

- `downloadSelection.ts`: each item's checkbox (`checkStateOf`: mixed when a read folder is partly chosen), what a
  click does (`toggled`), and the fewest rules that make the workspace hold what's chosen (`downloadRules`). A folder
  downloaded or removed whole is one rule; a folder partly loaded is completed item by item, since `cm` refuses to
  load a folder that holds anything already. The root is never removed, only its items.
- `downloadTree.ts`: the rows shown (`downloadRows`; each folder lists folders and xlinks first, then files, by name,
  as Files does: `downloadTreeOf`, `sortItems`), what Apply does to each (`downloadChangeOf`) and how a row shows
  it (`downloadChangeMarker`), the keys (`downloadKey`, a desktop tree's) and the body's state (`rootStatus`). Only
  what Apply changes stands out: checkboxes and names look as any other, and
  an item it downloads has a green Download pill at the row's end, one it removes a red Remove pill
  (`downloadChangeMarker`), so the change reads without its color too. What it keeps, leaves out or changes in part (a
  mixed folder) has none.
- `downloadTreeReads.ts`: what the folder reads give the tree (`downloadTreeReads`: the listings, what's loaded, the
  folders that failed to read) and when Apply can run (`canApply`).
- `downloadSize.ts`: the summary beside Apply (`downloadSummary`) and the size it shows (`downloadSizeOf`).

The summary says how many files Apply downloads and their size ("31,832 files (6.7 GB) to download, 2 to remove"),
so a pick that would fill the disk shows before Apply. Picks of files alone are summed from the folder listings
already read, which hold each file's size (`sizeFromListings`): no read. A folder or an xlink holds files no listing
read, so their count comes from the whole tree's listing, the one the search reads (`readsTreeSize`,
`useDownloadSize`, `explorer.sizeOfRepositoryPaths`, `RepositoryPathSearch.sizeOf`). The first folder picked
starts it: one `cm ls -R` per changeset, shared with the search, as Gluon lists its tree. After that, each set of
picks that stays put a moment (`useSettledValue`) is summed from the listing's file on disk, never the server.
Until the count is in, the summary counts the items picked and says it's counting files; if the listing fails, it
keeps the item count.

An xlink opens like a folder, as Gluon's tree does: its items are picked one by one. `cm ls <xlink> --tree=<point>`
lists the xlinked repository's items under it, the workspace's `cm ls` lists what of it is loaded, and `cm partial
configure` takes paths through it (`+/Packages/Engine/Runtime/Physics.cs`), loading the xlink with it. `cm` treats
it as any folder, refusing to load one it holds part of, so `downloadRules` completes it item by item. An xlink whose
repository can't be read shows its folder as one that couldn't be read. The tree lists a writable xlink at the
changeset it stores, as `cm ls --tree` resolves it, while `cm partial configure` follows its branch expansion rules
to their branch's head (seen with cm 11.0.16.10784): where the two differ, an item listed may not be the one
downloaded. No `cm` command lists a tree through those rules, and `cm xlink --show` prints an xlink's rules
only once the workspace holds part of it, one xlink a call, so the tree doesn't use it. The tree's listing for the search (`cm ls -R`) walks into xlinks and lists each as a folder; its `{name}`
tells it apart (`parseXlinkName`, `FoundPath.xlink`), and a match below one names the xlinks above it
(`FoundPath.xlinksAbove`, `WordMatchedPaths`), so the search's tree draws them as xlinks.

The tree and its search are `DownloadPicker` (with `DownloadTreeView`), which the New workspace dialog's folder page
shares; what the user did there (open folders, the row selected, what's ticked) is one value, `DownloadPicks`, changed
by the pure steps in `downloadPicks.ts`.

Items draw as Files draws them (`ItemIcon`, `iconTypeOf`). A search above the tree finds a file or folder anywhere in
it (`useRepositoryFileSearch` with `matching: 'words'`, `explorer.findRepositoryPaths`): it lists the whole tree only
once the user types (`listsTreeNow`), since most choose by opening folders and that listing is the server's heaviest
read. It searches what the tree shows (`downloadSearchOf`): the tree's changeset or, on a branch, the branch's head.

It matches as every list filter does (docs/architecture/lists.md "Filters"): every word typed is a whole substring, in
any order and case, of the item's name or the names of the folders above it, and at least one word is in its own name
(`pathMatchesWords`, in `shared/` as the main process matches: `WordMatchedPaths`). So "network unix" finds
`network/UNIX tools.pdf`, "network" finds the folder and not everything in it, and letters scattered along a path
("Nutsh" in `DevelopingCloudApplications…`) never match. Go to file keeps its own ranking of the best few
(`BestPaths`): there one file is wanted, here every match is. The matches come in the tree's order, the first
`WORD_MATCHES_SHOWN` (200) of them and one more to say there are more (`CAPPED_NOTE`, under the tree).

While searching, the tree shows only what it found and the folders above each match, open, the words marked in the
names (`foundTreeOf`, `HighlightQuery`), built from the paths alone, so it reads nothing more from the server. Each
row ticks as in the whole tree: a folder ticked means all it holds, and a folder the whole tree hasn't read shows mixed
when something below it is ticked the other way (`checkWithChoicesBelow`), or when an item found below it shows
otherwise, as a loaded folder does where the workspace holds only part of it (`stateOf`). A click acts on what the row
shows (`withFoundToggled`, `toggledFrom`): a folder shown mixed is ticked whole, never removed. Ticking opens the
folders above the item in the whole tree, which shows it there once the search is cleared. The rules walk the tree from
its root and would leave out a choice in a folder not read yet, and complete one by one a folder ticked whole that the
workspace holds part of, as `cm` won't download a folder it holds anything of: so the folders every choice needs are
read, open or not, however it was made (`foldersChoicesNeed`: the folders above each choice and such a folder, one
`cm ls` each, found as the reads come), and Apply waits for them (`choicesAwaitReads`, `canApply`). A row's checkbox shows once whether it's loaded is
known (`isLoadKnown`, `downloadSearchRow`): the folders above the matches have their loaded items read
(`foldersAboveResults`, local), kept while the dialog is open so typing on doesn't read them again. A match below a
folder that couldn't be read says so, and Apply doesn't wait for that folder. The tree a search shows keeps its own
selection and closed folders for as long as the query stays the same (`foundTreeViewFor`).

The whole tree stays as it was behind it, its folders open and its row selected: Esc, the field's ×, or Enter on a row
go back to it. Esc and × empty the search and leave the keyboard in the field, so typing searches again and ↓ goes into
the tree; Enter shows that row in the whole tree, selected, with the folders above it open, the keyboard on it. What's ticked is one set for
both, so the count under the tree is the same in either. Where the keyboard starts is decided once, as the chooser
opens (`keyboardStartsIn`): in the search field when it shows, else in the tree, so the dialog's Cancel never holds it
and Space can't close the dialog; opened on an item from Files' menu, in the tree on that item. The search waits for
the branch's head on a branch, and a field that shows later never takes the keyboard. From there it moves between the
field and the tree below it, the whole one or the one a search shows (`downloadPickerKeys.ts`):

- in the search field, every key types, Space too, as names hold spaces ("Continuous Delivery"), and no row is active,
  so only the field looks focused; Enter does nothing; ↓ (or Tab) goes into the tree, onto its first row unless one
  is active, which shows the tree's focus;
- in either tree, ↑ and ↓ move, Space checks or unchecks the active row, → and ← open and close folders, ↑ on the first
  row goes back to the field with no row active, and typing a letter goes back to the field with that letter added;
- in the tree a search shows, Enter shows the active row in the whole tree, and Esc goes back to the search field,
  empty, the whole tree showing as it was left.

The keys of the tree a search shows are told under it (`FOUND_KEY_HINTS`), as Enter and Esc don't do there what they
do in the whole tree.

In either tree the active row's highlight alone shows where the keyboard is, by the product owner's choice: no ring
around the tree or the row (a table's focused row has one). The keyboard never reaches a tree with no row active: it
activates its first as it takes the keyboard, unless a click gave it focus, which makes the row clicked active
(`rowActiveOnFocus`).

Showing what a search found as a flat list of paths, as Go to file does, was tried first and dropped: it lost where
the user was, its fuzzy ranking matched letters scattered along a path, and the tree shows the matches with no more
reads, as each path names the folders above it.

The tree, the results and the message standing in for them share one height (the dialog's `frame`), so
the dialog keeps its size whatever it shows. A workspace on a shelve has no search, as it has no tree.

## Applying

Apply runs one `cm partial configure +/<path> -/<path> …` in the workspace (`partialConfigureCommand`,
`workspaces.configurePartial`, `applyDownloads`). `cm` downloads and deletes as it configures, so no update follows.
It prints the same line every second as `cm partial update`, so its toast shows the files and bytes downloaded
(`readPartialUpdateProgress`); `--silent` would leave that line out.
One rule `cm` refuses (a path not found, something already loaded or not) fails the whole command and nothing changes.
It runs as an update (`operations.run`, `execute()`): it blocks other updates and switches of the workspace while it
runs, and refreshes what an update refreshes. Every `cm partial` command is a write of the workspace
(`changesWorkspace`), so it runs in a `cm shell` of its own that reads it from its input (`processCommand`): a choice of
thousands of items is still one command, past the command-line limit, rather than several that could stop halfway.

In a partial workspace the dialog says under its title that what's unchecked leaves this computer and stays on the
server (`chooseDownloadsNote`), since a red Remove pill could read as a delete from the repository. Apply's toast says
the downloads changed, or, on a standard workspace, that it is partial now (`applyDownloads`).

The dialog closes as Apply is clicked: the progress card shows the download and stops it, and a download of
gigabytes would otherwise hold the window for minutes. When an update or a switch already runs on the workspace,
Apply says so and the dialog stays open with the picks (`applyDownloads` returns null, `refuseWhileBusy`). If `cm`
refuses the choice, the error says why and the picks are gone; opening the dialog again shows the workspace as it is,
since a refused choice changes nothing.

## Making a standard workspace partial

`cm` has no command to convert a workspace: the first `cm partial configure` run in a standard workspace makes it
partial. So a standard workspace is offered **Choose what to download…** too, but only on a branch
(`choosesDownloads`), the only place the app makes one partial, and a dynamic one downloads files as they're opened.
The dialog says what applying changes, in the words of the Create workspace dialog's cards (`chooseDownloadsNote`,
its description): only what's checked stays on this computer, and it can't merge until it downloads the whole branch.
Nothing changes until Apply; Cancel leaves the workspace standard. The tree starts with everything checked, since a
standard workspace holds the whole branch, so the user unchecks what to remove.

The workspace's kind is read once per session (`workspaceKindQuery`), so `configurePartial` tells every window when
it ran on a standard workspace (`workspaceKindChanged`, also when it failed: `cm` may have converted it before
failing), and each reads the kind again (`forgetWorkspaceKind`). The current window's workspace info, whose `kind`
picks the update command, refreshes as after any update (`isAffectedByCheckinOrUpdate`).

## Making a partial workspace standard

**Download the whole branch…** makes a partial workspace standard, so it can switch to a label, a shelve or
another repository, and merge. It's offered on a partial workspace on a branch (`downloadsWholeBranch`): the current
workspace pill's menu (`currentWorkspaceMenu`, the `downloadWholeBranch` action) and the command palette
(`useWorkspaceCommands`, `workspace.downloadWholeBranch`). Whatever a partial workspace refuses (a switch, a merge,
an Apply shelve, a restore of left changes) ends with the same way out, `wholeBranchWayOut`: download the whole
branch, with a right-click on the workspace at the top of the window, which opens the menu that offers it. Off a
branch, it says to switch to a branch first. The main process words it from the workspace's selector
(`partialRefusal`, `noLoadedTreeMessage`); the renderer from the target of the switch (`toastWithChanges`'s
`onBranch`) or the workspace info last read (`partialWorkspaceWayOut`).

`cm` has no command to convert a workspace back, and `cm update` refuses a partial workspace with checkouts: a standard
`cm switch` to the branch the workspace is on downloads everything it holds and makes it standard
(`downloadWholeBranch` in `main/workspace/switchWithChanges.ts`, `switchesAs: 'standard'`). It runs as the switch with
pending changes does ("Switching with pending changes", shelves-and-switching.md): the changes are shelved first, as a
partial workspace shelves them, then brought back, merged as a standard workspace merges, or undone, as the user
chose (`WholeBranchChangesAction`). A switch that changes the workspace's kind reads the kind again afterwards, even
when it failed (`switchWorkspace`, `forgetKind`): a failure that comes after `cm` converted the workspace puts the
shelved changes back as the standard workspace it now is.

It asks first (`askWholeBranchDownload`, its words in `wholeBranchDownload.ts`): it names the branch and says
everything on it downloads, with no size estimate, which would cost a server read of the whole tree. With pending
changes it asks what happens to them (`wholeBranchCards`: bring them along, or undo them, `UNDO_CHANGES_DESCRIPTION`).
The toast says the whole branch is on disk, that the workspace is standard now, and what happened to the changes
(`wholeBranchToast`). The service forgets the kind it read and tells every window the kind changed
(`downloadWholeBranchOf`, `workspaceKindChanged`), also when the switch failed: `cm` may have converted the workspace
before failing.

## Merges

`cm` refuses to merge into a partial workspace, so it offers no merge into the workspace (`offersMerges`,
`components/mergesOffered.ts`): no merge, cherry pick or subtractive merge, nor their ranges, in the branch, changeset
and label menus; no Merge from branch…, Cherry pick changeset… or Undo the changes of a changeset… in the palette
(`mergeCommandsOffered`); no M in the Branch Explorer. Download the whole branch… makes the workspace standard first.
A merge on the server never touches the workspace, so it stays offered (`offersServerMerges`): Merge to… on a branch,
a changeset or a label, Merge current branch into another branch…, finishing a task and the task's next step in
Changes, though a task's merge page doesn't offer resolving its conflicts in the workspace
(`offersResolvingInWorkspace`). Apply shelve stays too, as `cm partial shelveset apply` (shelves-and-switching.md "A partial workspace"): a
shelve that needs a merge, applied or restored from left changes, stays shelved, and a toast says to apply it in a
standard workspace instead of opening the merge page (`workspaceTakesMerges`). `menuGrammar.test.ts` builds the menus
for a partial workspace. While the kind isn't known yet, every merge is offered, as most workspaces are standard. The app menu's Merge from Branch… stays enabled
there and does nothing, as its command isn't registered.

## Other operations it refuses

A partial workspace has loaded no one changeset (`cm` reports none), so New label in Labels asks which changeset to
label first, as a repository with no workspace does (`newLabel`, `labelsWorkspaceChangeset`): `cm` refuses to label the
workspace's own. Files offers no New xlink… (`newXlinkDirectoryOf`): `cm partial checkin` refuses a new xlink,
whatever it points to, even downloaded first, and `cm checkin` refuses a partial workspace; an xlink already checked
in, and downloaded, is edited and checked in there as anywhere. Choose what to download… picks what of an xlink it
downloads, so Files offers no Load its files on an xlink there (`unloadedXlinkOf`). A switch to a label or a shelve
stays offered and says to download the whole branch ("Making a partial workspace standard").

## Staying partial

Every update the app runs on a partial workspace is `cm partial update --dontmerge`, chosen by the workspace's kind
in `updateCommand` (`main/cm/updateArgs.ts`): Incoming's update, the update that merges the user's resolutions
(`updateWithMerge`; in Incoming, with the chosen paths, `updatePartialWithMerge`) and the one after shelving what
blocked it (`shelveBlockedAndUpdate`). It brings what the workspace
holds up to date, new items in its folders too, and downloads nothing else. Its progress is read by
`readPartialUpdateProgress`.
