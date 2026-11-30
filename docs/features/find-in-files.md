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
however many matches it holds (`lineMatches`), shown without its indentation, a long one cut to `MAX_EXCERPT`
characters around its first match (`lineExcerpt`). A search keeps at most `MAX_FOUND_LINES` lines; past them it stops
and says it shows the first ones.

## Streaming and stopping

`findInFiles.find` sends each batch's matches as a `filesFound` event, with how far it went, to the window that asked
(`useFindInFiles`, `nextFindInFilesSearch`), and resolves with how it ended. Stopping (Stop, a new search, leaving the
diff, the window closing) asks for no other batch and drops what the batch being read sends; the `cm cat` already
running finishes into the session's downloads, where the next search finds it, so nothing downloaded is wasted.
