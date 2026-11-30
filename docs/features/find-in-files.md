# Find in files

Finding text in the files of a diff (a changeset's, a branch's, a shelve's, a range's or a review's): every line where
it appears, in the version before the change, after it, or both. The diff's own Find (`useCodeFind`, docs/features/diff.md)
searches the one file shown; this searches all of them.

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
3. **What this session downloaded**: versions are downloaded into the session's downloads (`RevisionDownloads`, shared
   with the 3D model's materials), kept for the session (the latest `MAX_KEPT_BYTES`), so a second search (the query
   refined, another option) reads them again with no command. They are deleted as the app quits, or as the next one
   starts after a crash (`SessionFolder`).
4. **The rest in batches**: `READS_PER_BATCH` versions asked at once go in one `cm cat <revid:N@repo>;<file> …`, which
   the server resolves together. The next batch is asked as one is searched, so at most two `cm cat`s of a search run
   at once, and its first matches show after the first batch, not at the end.

A version that can't be read (purged, gone, a failed download), or that turns out binary or past `MAX_TEXT_BYTES`, is
counted (`FindInFilesProgress.unread`, "Some files couldn't be read") and the search goes on.

## Matching

The text is matched in the main process with the diff's own rule (`findInText`, `shared/textSearch.ts`): literally or
as a regular expression, matching case or not, whole words or not, line by line as Pierre breaks lines (LF, CRLF, a
lone CR), so the line and characters a result names are the ones the diff marks. Each line matched is one result,
however many matches it holds (`lineMatches`). With both versions of a file read, a line whose text is in both is told
once, as the version after's, and the others are marked as in one version only (`LineMatch.only`): by counting each
line's text in the other version, a repeated line paired with as many repeats (`linesInBoth`), not by a diff, so a line
that moved reads as in both, which it is, and the main process needs no diff library. Each line is shown without its
indentation, a long one cut to `MAX_EXCERPT` characters around its first match (`lineExcerpt`). A search keeps at most `MAX_FOUND_LINES` lines; past them it stops
and says it shows the first ones.

## Streaming and stopping

`findInFiles.find` sends each batch's matches as a `filesFound` event, with how far it went, to the window that asked
(`useFindInFiles`, `nextFindInFilesSearch`), and resolves with how it ended. Stopping (Stop, a new search, leaving the
diff, the window closing) asks for no other batch and drops what the batch being read sends; the `cm cat` already
running finishes into the session's downloads, where the next search finds it, so nothing downloaded is wasted.

## Where it is, and what it shows

Find in files takes the diff's files column while it's open (`FindInFilesPane`, `useFindInFilesPanel`, in
`DiffBrowser`), as a code editor's search takes its sidebar: the button on the files' filter bar (`FindInFilesButton`)
or ⇧⌘F (Ctrl+Shift+F, `findInFiles` in the registry) opens it, and Esc or ✕ gives the column back to the files, the
file last opened from a result selected. Closing it keeps the text, the options and the results: opening it again
shows them as they were. It searches the files the list shows (`DiffBrowser`'s `shown`: the filter and review mode
narrow it), a Unity asset's `.meta` riding on its row aside.

- **The form**: the text, with the diff's Find options in it (`FindOptionToggles`: match case, whole words, regular
  expression), the versions to read (Both · Before · After) and the file types. Enter searches; typing never does, as
  each search may download what wasn't read yet. Once a search ran, changing an option or the versions runs it again.
- **The status**: what was found as it comes ("Searching… 32 lines in 3 files", a thin bar for how far it went, Stop),
  then the count, "Stopped · …" or "No lines match"; and "Some files couldn't be read" (`findInFilesStatus`).
- **The results** (`findResultRows`): each file as the diff's list shows it (its icon, path and status, `ItemPathRow`)
  with how many of its lines matched, its lines under it, foldable (← → or a click). A line shows its number, its text
  in the code's font from a little before its first match (`lineParts`), the matches marked. Searching both versions,
  a line in both is listed once, unmarked, as the diff shows an unchanged line; one only in the version before reads
  `−` in the diff's red, one only after `+` in its green, and each row says which on hover ("In both versions",
  "Removed by this change", "Added by this change": `lineMarker`, `MARKER_TIPS`). The words "Before" and "After"
  on each row, tried in a mockup, said less than the diff's own marks and left a row in both unexplained.
- **Opening a result**: selecting a line (a click, ↑ ↓, ↓ from the field) shows its file's diff scrolled to the line
  on its version's side (`focusedLinesOf`), with the diff's own Find open on the text searched, every match in the
  file marked and stepped through as usual (`findSeedOf`, `useCodeFind`'s `seed`); the keyboard stays on the results.
  Another file selected in the diff drops it.

Why the files column, not a panel under the diff as the official client has: the results are files with lines under
them, which is what that column shows, and the diff keeps its height while they're read beside it. A bottom panel,
shown in the same mockup, took the diff's room exactly when its matches are being read.
