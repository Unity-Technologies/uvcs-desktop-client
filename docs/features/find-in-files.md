# Find in files

Finding text in the files of a diff (a changeset's, a branch's, a shelve's, a range's or a review's), or in the
workspace's pending changes (Changes, "In Changes" below): every line where it appears, in the version before the
change, after it, or both. The diff's own Find (`useCodeFind`, docs/features/diff.md) searches the one file shown; this
searches all of them. Both run the same engine (`findInFiles`: each kind plans its reads, `diffSearch` or
`pendingChangesSearch`, and one loop reads, matches and streams them) and show the same pane (`FindInFilesPane`, fed
each list's files by `SearchedFiles`: `diffSearchedFiles`, `changesSearchedFiles`).

## What it costs, and why it's read this way

Neither `cm` nor the server searches file contents: no command finds text in revisions. So each version searched is
read whole, as the official client does (it downloads every side of every file, one after the other, into temp files,
and shows the results once all are searched). Here each version is read the cheapest way there is, and nothing the
diff already told is asked again (`main/findInFiles`):

1. **Only what holds text** (`searchPlan`), decided from the diff's own entries, with no command: `cm diff` tells
   binaries, folders, links and xlinks apart (`DiffEntry.itemType`), and none is read. Only the versions asked (before,
   after or both), where the file has one (an added file has none before). A file whose two sides are one revision
   (a move alone, a change of permissions alone) is read once, its matches told on the side after: telling both would
   list each line twice. Only the file types asked (`fileTypesOf`: `.cs, html *.ts`).
2. **The workspace's disk first** (ARCHITECTURE.md "Revisions on disk"): a version the workspace holds unchanged is read
   from its file, never downloaded (`WorkspaceCopies`). Which revision the workspace holds at every path the search
   reads is asked once, in one `cm ls <file> <file> …` (`WorkspaceCopies.learnHeld`, `workspaceFilesListingArgs`: more
   only past a command line), not one `cm ls` per folder as a lone read asks. A workspace `cm ls` reads its metadata,
   not content.
3. **What this page downloaded**: versions are downloaded into the session's downloads (`RevisionDownloads`, shared
   with the 3D model's materials), kept while the page or Changes that searched is open (below, "What's kept, and for
   how long"), so a second search (the query refined, another option) reads them again with no command.
4. **The rest in batches**: `READS_PER_BATCH` versions asked at once go in one `cm cat <revid:N@repo>;<file> …`, which
   the server resolves together. The next batch is asked as one is searched, so at most two `cm cat`s of a search run
   at once, and its first matches show after the first batch, not at the end.

A version that can't be read (purged, gone, a failed download), or that turns out binary or past `MAX_TEXT_BYTES`, is
counted (`FindInFilesProgress.unread`, "Some files couldn't be searched") and the search goes on.

## Matching

The text is matched with the diff's own rule (`findInText`, `shared/textSearch.ts`): literally or
as a regular expression, matching case or not, whole words or not, line by line as Pierre breaks lines (LF, CRLF, a
lone CR), so the line and characters a result names are the ones the diff marks. Each line matched is one result,
however many matches it holds (`lineMatches`). With both versions of a file read, each line is paired by its text with
the other version's (`pairedLines`, a repeated line with as many repeats, in order): a line in both is told once, as
the version after's with its number before (`LineMatch.inBoth`, `beforeLine`), and the others are in one version only
(`LineMatch.only`). A file in one version only (added, deleted) is `only` in it, every line, as the diff paints it
whole (`SearchedRevision.onlyVersion`). Both versions of a changed file are always read: Before and After filter the
lines found (`filesShown`), at once and with no command, and every line is marked. Reading only the version asked,
tried, left a changed file's lines unmarked (telling a line removed needs the other version), and people search both
and narrow later. The lines come in a unified diff's order (`diffOrder`): a removed line just past the last line in
both before it, ahead of the lines added there. A count, not a diff, so a line that moved reads as in both, which it
is, and the main process needs no diff library. Each line is shown without its indentation, a long one cut to
`MAX_EXCERPT` characters around its first match (`lineExcerpt`). A search keeps at most `MAX_FOUND_LINES` lines; past
them it stops and says it shows the first ones.

**Matching runs in a worker thread** (`WorkerLineMatcher`, `matchWorker`), a file at a time: JavaScript can't
interrupt a regular expression, and one that backtracks without end (`(a+)+$` on a long run of `a`s) would hold the
main process, every window's commands with it, with Stop unable to reach it. The main process still plans the search
and reads every byte, so every `cm` rule stays there; it sends the worker each file's texts as strings (bytes
transferred cost about the same) and gets its `LineMatch`es back (`matchWorkerProtocol`). One worker is kept across
searches, and ended only when the search whose file it's matching stops (Stop, a new search replacing it, the pane or
the page closing) or the file takes past `MATCH_BUDGET_MS` (3 seconds; most files take a few milliseconds); the next
file starts another. A file past its time ends the search (`FindInFilesOutcome.endedBy`: "This regular expression is
too slow to search. Try a simpler one.", `TOO_SLOW_PATTERN`; "These files take too long to search.",
`TOO_SLOW_FILES`, for plain text), as the pattern would take as long on every other file. A worker that fails (it
can't start, it runs out of memory) fails the file it was matching and ends the search ("Couldn't search the files.
Try again.": `MATCHER_FAILED`), so no other worker starts for that search; why it failed goes to the console and the
log file once per app run (`WorkerLineMatcher`'s `log`). The worker is bundled on its own (electron-vite's
`?modulePath`, `startMatchWorker`) and runs from inside `app.asar`. Tests run the engine with `inProcessMatcher`, and
the worker's lifetime with workers of their own (`patternWorker`): only the app's build makes the bundle.

## What's kept, and for how long

A download is kept while something on screen needs it, and deleted when nothing does. Each user of a download holds a
claim on it (`DownloadHolder`, `DownloadClaims`); a file goes when its last claim goes, so two pages, or a page and
Changes, sharing a revision never delete each other's file.

- **A diff page** (a changeset's, a branch's, a shelve's, a range's, a code review's) holds what its searches downloaded
  while it's open: shown, under another page, or kept under another view (`KeptViews`). Its scope is its own, a
  new one each time the page opens (`pageDownloadsScope`, by the page object), carried to the page that takes its
  place as it moves within itself (a review's tabs: `replacePage`, `movesWithinTop`, `carryDownloadsScope`). Closing it (Back, its view
  going back to its list, another place opening) deletes them; opening it again downloads them again.
- **Changes** holds, for each pending change, the revision its workspace loaded: the version before it searched
  (`pendingChangeHolder`, one revision per change). Every read of the pending changes (`pendingChanges.list`, which
  every refresh of Changes reads, whichever operation or watcher asked for it) lets go of the changes no longer pending
  (`goneFromPendingChanges`): a check-in, an undo, an update or a switch deletes the versions before of the changes it
  took, and only those. The read deletes them as a side effect, without waiting for it: it's the one place every
  change to the pending changes passes through, and it already holds the list they're checked against, so no
  operation needs to know about downloads. A change whose loaded revision changed while it stayed pending (a switch bringing it along)
  holds the new one once the next search reads it, and lets go of the old one then. Changes' scope is the place's
  (below): leaving the workspace (another place, the home screen) lets go of them all.
- **A 3D model's diff** (docs/features/model-diff.md, "Materials") holds what it downloads (its textures, its
  materials, the `.meta` files a repository's tree read to find them) for the page that shows the model, as its
  search's are; in a view (Changes, a details panel in Changesets or Branches), for the place.
- **The place's views** share one scope for each visit of the place (`placeDownloadsScope`, from the session's
  `placeVisit`, provided around every view by `KeptView`): a new visit when the window opens another place or comes
  back from the home screen, the same one when it opens the place it shows again (start-up, recents, the switcher).
  A scope per item a details panel shows, tried, would end on an effect's clean-up, which a kept view runs while its
  panel stays open. On the home screen, what's read is the window's.
- **A window closing**, or loading its page again (Reload, once the main frame's navigation to another document is
  done), lets go of everything its pages and views held (`WindowDownloads`, on its web contents' `destroyed` and
  `did-navigate`; not as the navigation starts, as the page may cancel it and stay).

The window tells the main process which scope ended (`api.downloads.release`), from its navigation and session stores
(`releaseDownloadsOfClosedPages`, `openDownloadsScopes`), never from a component's clean-up: a view kept hidden runs its
effects' clean-ups while its pages stay open (renderer.md "Views keep their place"), and StrictMode runs them on a page
that stays. A scope ended is never named again, and the main process remembers it until the window's page loads again
or the window closes (`DownloadClaims`: the scopes each window ended, its generation, whether it closed). Whether a
holder may claim is decided as it claims, whenever it was made: a page's search goes on until its pane unmounts and
stops it, and a model's lookup until it ends, so what they ask for after the page closed (the next batch, a `.meta`
read, a texture queued) is read and never kept. Each main-frame navigation to another document, once done, starts a new
generation (`WindowDownloads`), whose holders are the only ones that claim from then on. A download in flight that
every holder let go of meanwhile is deleted once it lands and its reads read it.

The safety nets stay: whatever holds them, the latest `MAX_KEPT_BYTES` (1 GB) are kept at most (a page's revision past
it is downloaded again by its next search), and the folder is deleted as the app quits, or as the next one starts after
a crash (`SessionFolder`). Keeping them for the whole session, tried, left a closed page's files on disk until
the app quit.

## Streaming and stopping

`findInFiles.find` sends each batch's matches as a `filesFound` event, with how far it went, to the window that asked
(`useFindInFiles`, `nextFindInFilesSearch`), and resolves with how it ended. Stopping (Stop, a new search, closing the
pane, leaving the diff, the window closing) asks for no other batch and drops what the batch being read sends; the
`cm cat` already running finishes into the session's downloads, kept for the page, and a search that replaced it
joins that download (`RevisionDownloads`' `downloading`) rather than asking it again, so typing never downloads a
file twice. Only Stop, closing the pane or closing the page stops asking for downloads; a new search asks for what it
still needs.
The search's answer (the call's reply) and its batches (`filesFound` events) reach the window by different ways, and a
fast search's answer may come before its last batch: a batch after its search ended done is kept
(`nextFindInFilesSearch`), as it was sent before the answer; one after Stop is dropped.

## Where it is, and what it shows

Find in files takes the diff's files column while it's open (`FindInFilesPane`, `useFindInFilesPanel`, in
`DiffBrowser`), as a code editor's search takes its sidebar: the button on the files' filter bar (`FindInFilesButton`)
or ⇧⌘F (Ctrl+Shift+F, `findInFiles` in the registry) opens it, and Esc or ✕ gives the column back to the files, the
file last opened from a result selected. ⇧⌘F with text selected on one line of the diff, or in a review comment shown among
its rows, searches it at once, as code editors do (`openOn`, `searchTextOfSelection`, read with `pageTextSelection`). Closing it keeps the text, the options
and the results: opening it again shows them as they were. It searches the files the list shows (`DiffBrowser`'s
`shown`: the filter and review mode narrow it), a Unity asset's `.meta` riding on its row aside.

- **The form**: the text, with the diff's Find options in it (`FindOptionToggles`: match case, whole words, regular
  expression), the lines to show (Both · Before · After, a filter of what was found: Before, the lines in the version
  before, removed or in both; After, those after, added or in both) and the file types. Typing in the text or the
  file types searches once typing pauses (`SEARCH_PAUSE_MS`, 300 ms; `asYouTypeStep`); Enter and a changed option
  search at once. An emptied text clears the results. A regular expression typed halfway searches nothing, and the
  status says "Not a valid regular expression" (`typedQuery`, `INVALID_PATTERN`). A pause repeating the search asked
  last asks nothing while that one runs or after it ran to its end; one stopped, failed or ended early is asked again
  (`pauseRepeats`). The results on screen stay until the next search finds its first line, or ends with none
  (`resultsOnScreen`, `previous`), with the text they were found with, which a line selected marks: nothing blanks or
  flashes between two searches, and a search stopped before a line of its own (Stop, Esc, leaving the view) leaves
  them. A diff whose revisions are more than the downloads keep (`FindInFilesOutcome.fitsInDownloads`, past
  `MAX_KEPT_BYTES`) would download again on every pause what the cap let go: once a search says so, typing no longer
  searches and the status says to press Enter (`SEARCH_ON_ENTER`, before any other note, and not while the search
  Enter started runs), until a search that fits (fewer file types) runs to its end (`ranToEnd`: one stopped, capped or
  ended early keeps the hold); emptying the field forgets nothing of it. Only what was downloaded counts: a revision
  the workspace's disk served (`RevisionDownloads.readFrom`'s `fromDisk`) counts for nothing.
- **The status**: what was found as it comes ("Searching… 32 lines in 3 files", a thin bar for how far it went, Stop),
  then the count, "Stopped · …" or "No lines match"; "Searching…" alone while the results are still the search's
  before; "Some files couldn't be searched" (unreadable, binary or too large); or why it ended early
  (`TOO_SLOW_PATTERN`, `TOO_SLOW_FILES`, `MATCHER_FAILED`), after the count of the lines it listed, the note to
  press Enter first (`findInFilesStatus`).
- **The results** (`findResultRows`): each file as the diff's list shows it (its icon, path and status, `ItemPathRow`)
  with how many of its lines matched, its lines under it, foldable (← → or a click). A line is drawn as the diff draws
  one (Pierre's gutter with `diffIndicators: 'bars'`): its numbers before and after when both versions were read
  (`lineNumbersOf`, `FileMatches.bothVersions`, a dot in a version it isn't in), else its one number, as the diff of an
  added file has one column, in columns as wide as the widest number found (`lineNumberDigits`), grey for a line in both
  versions; for a line only before, a dotted red bar, red numbers and the red tint; only after, a solid green bar,
  green numbers and the green tint; and says which on hover ("In both versions", "Removed by this change", "Added by
  this change": `lineMarker`, `MARKER_TIPS`). A line right after the line above it, marked alike, touches it, so lines next to each other in the file
  read as one block, as the diff's do (`followsAbove`); any other line keeps a 2px gap over it, a place of its own in
  the file. Joining every line, tried, read as one hunk of lines that aren't next to each other. Then its text in the
  code's font, from its start unless its first match
  is far into it (`lineParts`), the matches marked. Tried and dropped, in a mockup and in the app: the words "Before"
  and "After" on each row, which left a row in both unexplained; a `−` or `+` beside one number; numbers in a small
  box; `=`, `−`, `+` signs and "Bef." and "Aft." headings, which took the narrow column's room from the text.
- **Opening a result**: selecting a line (a click, ↑ ↓, ↓ from the field) shows its file's diff scrolled to the line
  on its version's side, selected as a link's lines are (`focusedLinesOf`), its matches marked in the search's color,
  on both sides for a line in both (`findSeedOf`, `foundLineMarks`, `useFoundLineMarks`); the keyboard stays on the
  results. No Find bar opens: opening the diff's own, tried, put a second search over the first. Another file selected
  in the diff drops the marks.

Why the files column, not a panel under the diff as the official client has: the results are files with lines under
them, which is what that column shows, and the diff keeps its height while they're read beside it. A bottom panel,
shown in the same mockup, took the diff's room exactly when its matches are being read.

## In Changes

Find in files searches the pending changes the list shows (its filter and review mode narrow them; a Unity asset's
`.meta` rides on its row aside) with the same pane, keys and results as a diff's: it takes the list's column while open,
check-in panel included (`useChangesFindInFiles`, in `PendingChangesPanes`), ⇧⌘F or the button on the list's filter
bar opens it, a line found selects its change and shows its diff at the line, marked (`changeLineLinks`), and Esc
gives the list back with that change selected. The line is marked once its change is selected, after the diff on
screen settled its unsaved edits (`selectAfterLeaving`), and until another change shows (`keepsFound`); a line found in
an asset shows the asset, not its `.meta` (`metaShownWithFound`). The request names its files as pending changes
(`FindInFilesScope`, `kind: 'pendingChanges'`), a second kind of the same call: the streaming, stopping, events and
results are the diff's, and only what is read differs.

**What it reads** (`pendingChangesSearchPlan`, decided from what `cm status` told, with no command):

- **The version after is the file on the workspace's disk**, read with no command. A file past `MAX_TEXT_BYTES` is
  passed over without reading it (a project's textures and models), and one that turns out binary is passed over
  too, not counted as unread (`SearchedVersion.textUnknown`): `cm status` doesn't tell text from binary.
- **The version before is the revision the workspace loaded**, where the workspace's tree holds the file. Which
  revision that is, `cm status` doesn't print, so one `cm ls <file> <file> …` of every file read asks it
  (`WorkspaceCopies.loadedRevisions`, `loadedRevisionsListingArgs`; more only past a command line): its revision, size,
  hash and whether it's text, and for a checkout (listed as revision -1) the one it was checked out from
  (`parentrevid`). A binary or one too large is never downloaded. Each is then read as a diff's are: from this
  session's downloads, else downloaded with its batch in one `cm cat` (`RevisionDownloads`). A changed file's
  revision is never on the disk, so the first search downloads them; the next reads them again with no command.
- **A file removed with `cm rm`** is no longer in the workspace's tree, which `cm ls` can't list: one `cm fileinfo` of
  every such file and its folder, each folder once (`removedItemsArgs`, `removedItemSpecs`, the rule of the diff's own
  read, `removedItemSpec`) names its loaded revision (`RemovedRevisions`). Only when the search holds one. What `cm
  fileinfo` told is kept only until the workspace changes (`WorkspaceCopies.generationOf`, which the watcher moves on),
  which an open Unity editor does often, writing its own files; a listing that failed is never kept. The revision is
  read by its spec (`RevisionDownloads.readSpec`) in one `cm cat` of those asked together, and kept for its change as
  any version before is (above, "What's kept, and for how long").

- **A deleted file whose path another change has** (`pathTaken`: a delete kept on disk beside the private file at its
  path) is not read: results are named by path, and a path is the item now there (`changesByPath`), the one the row,
  the diff and Files open.

So a first search sends one `cm ls`, one `cm fileinfo` if a removed file is searched, and `cm cat`s for the versions
before; the next sends nothing until the workspace changes, when it sends the `cm ls` and the `cm fileinfo` again. A
search of files with no version before (added, private) or whose versions are one (below) sends none. What the `cm ls`
told is kept by `WorkspaceCopies.loadedRevisions` until the workspace changes (`generationOf`: a checkout, an edit,
an operation), as typing runs one search per pause; only the paths it hasn't listed are asked, one listing at a time
(searches close together wait for the one under way). A path a listing failed on is kept apart: a search on a pause
(`FindInFilesRequest.onPause`) doesn't ask it again, as `cm` fails a listing for a path its tree hasn't, which would
otherwise be asked at every pause; Enter or an option asks it again, so a failure never sticks.

**Each kind of change:**

- **Changed, checked out and changed, replaced, hidden changed**: both versions, paired as a diff's lines are.
- **Added, copied, private, ignored**: the disk alone, every line added (green).
- **Deleted from the disk** (`locallyDeleted`): the revision loaded alone, every line removed (red); the tree still
  holds it. **Removed with `cm rm`** (`deleted`): the same, named through its folder.
- **Moved**: the revision loaded where the tree holds the file: at its new path after `cm mv`, at its old path after a
  move on the disk (`locallyMoved`). One rule (`loadedPathOf`) for this search and the change's diff
  (`changeDiffSources`), whose loaded side names the file it is the past of (`workspaceBase.of`), so it is edited and
  discarded in place as any change is.
- **Checked out with no edits, or moved alone**: the two versions are one; the disk is read once, its lines in both.
- **Folders, links and xlinks**: never read.

**Files that change while it searches**: each file on the disk is read once, as its batch comes, and searched as it
was then; nothing watches it. A file written after its batch shows its lines as they were, and the next search reads
it again. A search is short, and the next pause or Enter searches again.
