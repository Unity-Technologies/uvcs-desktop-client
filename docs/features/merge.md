# Merge

The merge page, its conflict resolution, external merge tools and finishing a task (`features/merge`,
`features/mergeTask`, `main/merge/mergeTools`).
The rule that no tool ever opens by itself is in ARCHITECTURE.md ("No external tool opens by itself").

## Merge tools

`cm` has no way to run its merge tool for one chosen conflict (`--resolveconflict` is for directory conflicts only;
`--merge` runs it for every file), so the app runs the tool itself, per file (`main/merge/mergeTools`):

- Found per OS (`knownTools`, `detectTools`), the editors' way (docs/features/open-with.md "Finding apps"): inside
  their app wherever the OS records it (`identity`, `inInstall`: a bundle Spotlight knows, a folder an uninstall entry
  names), else at their usual locations, else on the PATH. Each shows its app's icon (`AppIcons`). The tools: the UVCS
  merge tool and Semantic Merge (the Desktop GUI run as `xmerge` or `semanticmerge`, `uvcsGui`: `macplasticx` in
  PlasticSCM.app, `plastic.exe` next to `cm.exe`, `plasticgui`), VS Code and its forks, JetBrains IDEs, Sublime Merge,
  KDiff3, Beyond Compare, Meld, P4Merge, Araxis and FileMerge (`opendiff`, only with Xcode) and WinMerge on Windows,
  each with the three-way command line of its docs (cross-checked with Git's `mergetools/*`). The user can add any
  program with an arguments template (`{base}` `{yours}` `{incoming}` `{result}` and their `…Name`s;
  `CustomMergeToolDialog`, `addCustomMergeTool`, which picks it nowhere: the caller opens the file in it or picks it for
  a row). Settings keep the user's tools and per-tool arguments ("How <tool> opens", in the row's dialog below).
- **What opens which file** (Settings › Merge, `MergeToolsPane`; `mergeToolFor`, `useFileMergers`): rows tried top to
  bottom, the first that matches wins (`mergeToolRules`), each a list of file patterns and a tool or UnityYAMLMerge;
  last, every other file (`mergeTool`: `auto`, the UVCS one, else the first found; a pick no longer on offer falls back
  to it). A file opens in a `Merger`: a tool, or UnityYAMLMerge with a fallback tool for what it can't merge
  (`fallbackToolId`, `auto` until picked: every other file's tool). A row of UnityYAMLMerge names the newest editor's
  (`unityyamlmerge`) or one editor's (`unityyamlmerge:<version>`); on a file UnityYAMLMerge wouldn't run on (not Unity
  YAML on both sides, or decided by the user already: `smartMergeVersions`) the row opens its fallback straight away,
  so "Resolve in…" names what really opens. Patterns (`lib/filePatterns`) are extensions (`.cs`), names with `*` and
  `?` (`*.prefab`), or paths from the workspace's root with `**` crossing folders (`Assets/Data/**`; one holding a space
  goes in double quotes, `"Assets/Third Party/**"`), matched in any case on Windows and macOS and exactly on Linux
  (`fileNamesIgnoreCase`). A row whose tool, or editor, isn't found here is passed by, and says so ("Not found on this
  computer", named by `knownNames`); removing a tool of the user's drops its rows and makes it no row's fallback. With
  nothing imported, the rows are Unity assets in UnityYAMLMerge (`UNITY_YAML_MERGE_RULE`, `UNITY_YAML_PATTERNS`: `.unity`,
  `.prefab`, as the official client sets them up; Unity's Manual lists `.meta` too, but UnityYAMLMerge rejects real
  `.meta` files, "not a valid text serialized YAML file", in every version tried, so a `.meta` conflict opens in its own
  row's tool; users add other
  YAML-serialized assets, `.asset`, `.mat`, `.controller`…, to the row) and C#, Visual Basic
  and Java in Semantic Merge (`SEMANTIC_MERGE_RULE`), as the official client sends them. The pane lists the rows read-only, one line each, all 34px
  (`--merge-row-height`, a little roomier than a list's), in one grid (`MergeToolsPane`, `mergeToolRows`): a rule's
  file types in the code font, as many as the files column holds then " +N" (`fitFileTypes`, by the text's width as the
  row draws it: `useFilesFit` measures the column as the pane resizes and the text in its font, `fitsWidth`; every one
  in the tooltip; the list is cut, never the count), then the tool: a fixed icon cell and its name, every icon in one column (the pinned Unity Editor's version
  after UnityYAMLMerge's name, quieter). The tool's tooltip is how it's launched, its command line quoted where needed
  (`commandLine`), with "If it can't merge: <tool>" for UnityYAMLMerge; a tool that isn't here shows its name quieter,
  a warning in its icon cell and why in the tooltip; with no merge tool at all, every other file's row reads "No merge
  tool found". Every other file's row is last and names the tool that really runs. Only in a very narrow pane does the
  tool go under the file types (a container query on the frame). A row's click, or Enter, opens its edit dialog; its
  "…", shown on hover or focus, holds Edit…, Move up, Move down and Remove (`rowMenuEntries`; every other file's only
  Edit…). The dialog (`MergeRuleDialog`, `mergeRuleDraft`), each field a label, its control and its hint: "Files"
  (chips: `TokenField`, `lib/tokenInput`: a space, comma, semicolon or Enter makes a chip, double quotes keep spaces in
  one, pasting splits into chips, Backspace in an empty field takes the last away, ArrowLeft moves onto the chips and
  Backspace or Delete removes the one it's on (`tokenKey`), each chip's × removes it, each value once; its visible label
  names it for screen readers; Enter never submits; what's typed but not a chip yet counts, and Save makes it chips: `draftPatterns`), "Opens in" (the Apps page's picker, `AppPicker`: its icon, name and path; each tool once:
  the UVCS merge tool, Semantic Merge, UnityYAMLMerge with the path of the editor's picked under it, as every tool shows
  the program that runs, and Smart Merge, Unity's name for it, only in its tooltip, then the others found and the user's, `toolChoices`), then for a tool "How <tool>
  opens", its arguments in place (stored per tool, so they apply wherever it opens; "Back to its own arguments",
  "Remove <tool>" for the user's own, which removes it everywhere with the rows that open in it, this one too, and
  closes the dialog; saved with the rule, `argsToSave`), or for UnityYAMLMerge (whose arguments are
  fixed, `UNITY_YAML_MERGE_ARGS`) "Unity Editor" (a select: "Newest installed (6000.5.0f1)", then each installed
  version; one gone stays, saying so: `editorOptions`) and "If it can't merge" (`fallbackChoices`). Its menus scroll when long (docs/architecture/renderer.md "Long menus scroll"). Save stays off until a rule has a
  file type and the arguments name `{result}` (`saveProblem`); a new rule is added only on Save. No dialog opens over
  it but "Choose another app…", to add a program, which shows and saves at once, before the list holds it
  (`withAddedTools`; `savedDraft` keeps an id picked as it is). Binary files have no rows: no tool opens them.
- **No "Automatic" in Settings › Merge.** Every other file's tool and UnityYAMLMerge's fallback store `auto` until one
  is picked (`AUTO_MERGE_TOOL`: "not picked yet"), and the pane and the dialog show the tool it resolves to, the UVCS
  merge tool, else the first found (`resolvedToolId`, `MergeToolList.preferredId`), as the merge page opens it; picking
  one stores its id, while leaving it untouched keeps `auto` (`savedDraft`). An "Automatic" choice was tried and
  dropped: it hid which tool runs and how it's launched, and its arguments couldn't be seen or edited. The Apps page
  keeps its Automatic for editors and terminals.
- **Imported once** from the official client (client.conf's `<MergeTools>`, `readLegacyMergeTools`,
  `legacyMergeToolSettings`; ARCHITECTURE.md "Own config"), on the first run that has rows (`legacyMergeToolsImported`,
  apart from the recent branches' import, so a user who ran the app before gets it too). With nothing to import, the rows are the app's own
  (`DEFAULT_MERGE_TOOL_RULES`), without Semantic Merge's for a user who picked their own tool. Each entry for some files
  becomes a row, by the official client's order; its entry for every text file becomes every other file's tool, only
  while the user's is still `auto` (not picked yet), and nothing after it is read, as the client never goes past it (even when the app can't read its tool). An entry whose
  first tool is `UnityYAMLMerge` becomes a row of UnityYAMLMerge for its extensions, the tool chained after it its
  fallback (`auto` when there's none, or when it's every other file's tool anyway: `withAutomaticFallback`); its
  stored path is dropped, the app runs the newest Unity Editor's. With no such entry, the app's own Unity row comes
  first (`UNITY_YAML_MERGE_RULE`). The client's own tools become the app's (`plastic xmerge`,
  `plasticgui`, `macmergetool`, `gtkmergetool` the UVCS merge tool; `semanticmerge` Semantic Merge); a known program
  (VS Code, Rider, KDiff3, P4Merge...) becomes the app's own entry for it, with the app's arguments; any other program
  becomes a tool of the user's, `@basefile` `@sourcefile` `@destinationfile` `@output` and their `…symbolic`s turned
  into `{base}` `{incoming}` `{yours}` `{result}` and their names, an argument holding a variable the app has no value
  for (`@fileencoding`, `@mergetype`...) dropped, with the switch before it when the variable was the whole argument
  (`-e @fileencoding`). Left out: binary entries and binary merges, the client's own scripts
  (its `diffscripts` folder: Word documents, which are binary), regular expressions, a command that saves nowhere. While every other file opens in the UVCS merge tool once imported
  (`auto`, or the UVCS merge tool picked by name: `sendsCodeToSemanticMerge`, the one test of both paths), C#, Visual Basic and Java go to Semantic Merge (the client does so), but those
  a row sends elsewhere; a user who picked their own tool for every other file keeps C# there, and with no client.conf
  to import such a user gets the default rows without Semantic Merge's, the Unity row kept (`importMergeTools`); a row that sends files where every other file
  goes anyway, and that no later row could take, is dropped (the Windows client's `.meta` row).
- `mergeTools.resolve` saves the three versions to temp files named after the file (`a.BASE.ts`...), writes the result
  file with the file as it stands in the app (the automatic merge with its markers, or the user's picks), runs the
  tool without a shell (`.cmd` launchers through `cmd.exe`, arguments quoted: `spawnCommand`), and waits. Few tools tell saving from
  cancelling by their exit code, so the result file decides (`judgeToolResult`): unchanged means nothing was resolved;
  saved text becomes the file's decision (markers left count as conflicts left). Text files only: no tool really
  merges binaries, so a binary keeps one of its versions, picked in the app (`waitsForTool`). "Stop waiting" kills the tool process and takes what was saved so far, as soon as it exits: a launcher's
  app still holding its output doesn't keep the file open.
- **UnityYAMLMerge** (Unity's Smart Merge, by the Unity Manual's name for the tool, `UNITY_YAML_MERGE_NAME`: it merges
  scenes, prefabs and other assets by their objects) runs only for a file whose row picks it, and only on Unity YAML the
  user decided nothing for yet (`smartMergeVersions`, from `decidedByUser`): its fallback opens only when it doesn't
  merge the file, and a toast says so ("UnityYAMLMerge couldn't merge Hero.prefab", `fallbackOpensMessage`; a run's
  strip names the fallback once it has the file, `runStripWords`). Two calls, so each phase shows what really happens:
  `mergeTools.smartMerge` with the versions the page already read and the editor the row names (no `cm` command), while
  the file reads "Merging…" and its banner "Merging <file> with UnityYAMLMerge…" with Stop (stopping it opens nothing,
  even a stop that reaches main as it ends on its own: the renderer remembers it, `stopMergeToolSession`,
  `wasStopped`); then, if it didn't merge, `mergeTools.resolve` opens the fallback as any tool. With no fallback found,
  the file fails to open and says why. While UnityYAMLMerge (or a tool) has the file, its menu
  offers no Keep or Start over, as its toolbar offers none (`conflictMenuEntries`); and should the user decide the file
  meanwhile (from another file's selection), that decision stands: UnityYAMLMerge's merge is dropped and nothing opens
  (`ResolveOptions.stillUndecided`). A file goes to it when its two sides are text and start with
  Unity's YAML header (`isUnityYaml`), whatever its extension (`unityYamlMergeTakes`, the one test of the page and of
  main); a `.meta` file has none, and UnityYAMLMerge rejects it anyway, so it opens straight in a tool, the rule's
  fallback if a user adds `.meta` to the Unity row (the sandbox's `Player.prefab.meta` opens in every other file's). A base
  revision of Unity's YAML that was an empty file (checked in empty, then filled differently on each side) becomes an
  asset with no objects (`EMPTY_UNITY_YAML`), as UnityYAMLMerge refuses an empty file; a file added on both sides never gets here, `cm` makes
  it a directory conflict. It runs with
  no window (`windowsHide` on Windows, `toolSpawnOptions`) and no fallback tool of its own (`UNITY_YAML_MERGE_ARGS`: `merge -h
  --force --fallback none`: `--fallback none` keeps the tools its `mergespecfile.txt` names from ever opening, the
  rule's fallback opens instead; `--force` changes nothing for `.unity` and `.prefab`, and lets it merge any
  YAML-serialized asset a user adds to the row instead of handing it back). Only exit code 0 counts (`judgeSmartMerge`): on 2 (conflicts
  left) it still writes a result holding the base's values where the sides disagree, so that result is dropped; 1
  means it couldn't read or merge the file. A failure other than conflicts left is warned in the console (`[smart
  merge]`, with the end of its stderr). Its merge reads "Merged by UnityYAMLMerge"; "Resolve in…" on it opens the tool on
  UnityYAMLMerge's result, and Start over makes the file undecided again, so the next "Resolve in…" lets UnityYAMLMerge try
  again. Its size ceiling is the page's: a version over `MAX_TEXT_BYTES` (10 MB) is a binary to the page, which no tool
  opens, so UnityYAMLMerge isn't tried on it either. In practice it's lower: a text conflict of about 3.5 MB overflows the
  stack of the page's own line merge (`diff3Merge`, as it loads the file), before UnityYAMLMerge could be asked. It comes
  from every Unity Editor installed, the newest release first
  (`findUnityYamlMerges`, `compareUnityVersions`: releases before alphas and betas; `UnityYamlMergeTool`, its id
  `unityyamlmerge:<version>`, and `unityyamlmerge` for the newest one, `unityYamlMergeOf`), found as Unity Hub keeps editors
  (`findUnityEditors`): its editors folder (`/Applications/Unity/Hub/Editor`, `C:\Program Files\Unity\Hub\Editor`,
  `~/Unity/Hub/Editor`), the folder picked in the Hub (`secondaryInstallPath.json` in the Hub's config folder), the
  editors located by hand (`editors-v2.json`, `editors.json`) and the install made without the Hub; inside an editor,
  `Contents/Helpers` on macOS since Unity 6.3 (`Contents/Tools` before), `Data/Tools` on Windows and Linux. Settings'
  Unity row says whether it's found, and which editor's it uses in its tooltip (`unityRowNote`, `unityRowTip`).
  Sandbox: `scripts/sandboxes/smart-merge.sh`.
- The workspace is never touched: the outcome is a decision like any other, written when the merge completes.

## Merge page

Every merge opens the merge page (`features/merge`), into the workspace or into a branch on the server, wherever it is
asked for: merging, cherry picking or undoing changesets, applying a shelve, "Merge to … on the server…", finishing a
task (below). One preview, one way to resolve, one button.

The page is a preview until "Complete merge" (into the workspace) or "Merge into <branch>" (into a server branch, the
branch's last name). Its header is one row: a "Preview" pill (its
tooltip: nothing is written until then), the title fitted as a whole (`fitMergeTitle`: the words stay, the branches give
way from their middle; it keeps that room in a narrow window, docs/architecture/lists.md "Long names"), the changesets it combines
("cs:3 → cs:5"; a click lists them with the base), where it stands ("2 resolved · 5 to decide", "7 conflicts to
decide" before any is resolved, `planProgress`; merged automatically counts as resolved; the full summary in its
tooltip) and the merge button, the primary action only once nothing waits. Merging into a server branch, a second row
holds the changeset comment (`Merge from <source>`) and the button.
The list (`MergeItemList`) is every list of changed files (docs/architecture/lists.md "Lists of changed files") in three groups,
"Directory conflicts", "File conflicts" then "Changes to apply" (`mergeItemGroups`), each by path, directory
conflicts first as each one decided can move, remove or add file conflicts. The directory conflicts inside a writable
xlink follow in a group of their own for each repository ("Directory conflicts in engine",
`xlinkedDirectoryConflicts`): deciding them changes that repository (Directory conflicts, "Xlinks"). Each conflict group counts its conflicts
resolved instead of all it holds ("1 of 3", what is left to decide in its tooltip: `mergeGroupProgress`). The list has
the filter (the "!" chip for conflicts,
`mergeItemTones`), List or Tree, and several items selected at once, whose menu keeps yours or the incoming version of
every conflicting file among them, or the base when every one of them has one (`keepVersionEntries`). One item's menu is any changed file's (docs/architecture/lists.md "One
menu": history, open or save the incoming version, Copy) with what a merge adds (`mergeItemMenu`): a conflicting file, the same
entries as in Incoming (`conflictMenuEntries`), "Resolve in <tool>" (what the file opens in, `useFileMergers`, UnityYAMLMerge included; disabled while files resolve one by one) and "Resolve with ▸" every other way, opening it there this once (`otherMergers`: every other tool, and UnityYAMLMerge on Unity YAML; none while files resolve one by one), Keep yours,
incoming or base (where it has one), Start over once decided, annotate at the incoming revision `cm` names for it, and "Open version ▸" Yours (the
workspace file; the destination's version merging into a server branch), Incoming and Base (`openableVersions`): a
text in the user's editor, a binary with its default app (`oneClickApp`: the editors are for text; a known binary is one before its versions
are read, `opensAsBinary`). A binary's
versions open only from there: its menu drops the list's "Open this revision in <editor>" and "Open this revision
with ▸", which would open the incoming one a second way, and keeps "Save this revision as…" (`withConflictOpening`,
in Incoming too). A version taken
out of the repository opens under a name that tells which it is (`versionCopyName`: `hero.INCOMING.psd`, as the merge
tools name theirs), so two versions open side by side in one app don't look alike; a directory conflict its
panel's choices, Keep both under the name it was given, else the one the panel suggests, each applied as it's picked
("Directory conflicts" below). A directory conflict holding another directory conflict (a folder added on both sides, a file
in it added on both) is its folder's row in a tree: selecting that row selects the conflict, and its menu acts on it alone (`mergeItemAt`, `mergeItemsActedOn`). A clean change isn't annotated: `cm` names only the
merge's changesets, where the file may not have changed. A folder added with its files is listed once, through them
(docs/architecture/lists.md "Folders once"). A Unity asset's `.meta` among the changes to apply is listed with it; a conflict never
is, the asset's nor its meta's (`pairMergeMetas`): each is a decision with its own panel. The page starts on the
first item that needs the user in the order the list shows (`startingItem`), past the file conflicts that merge by
themselves: while a file before it is still loading, which may merge by itself, the page shows a spinner and waits
(`mergeDetailOf`), and it never moves a selection made. With nothing to decide, it starts on the first row. After a
run it goes back to the first item still waiting (`firstWaiting`). Directory conflicts are named in plain words
("Added on both sides with the same name", `directoryConflictWords`), not `cm`'s ("Evil twin conflict"). Under its
choices, a directory conflict on a file diffs the incoming item with yours or with the base ("Incoming ↔ Yours", "Incoming ↔ Base",
`comparisonsOf`, `comparedVersions`): each side read by its path at the merge's changesets (`MergePlan.contributors`),
never by item id, since a directory conflict names no repository and an id under an xlink is another item; a side
that deleted the item is empty. The base only in a merge (undoing, `cm`'s base is the changeset undone; cherry picking,
the picked one's parent) and for an incoming item that was there before; it is read at the item's old path, so a folder
above it moved too finds nothing and the diff says so. No `cm` command beyond the versions read. A folder or an xlink
has no comparison, nor a plan that didn't name the changesets. Sandbox:
`scripts/sandboxes/merge-conflicts.sh`. A text with a line too long to draw unwrapped wraps, as in a diff, and isn't edited in the app:
diff.md "Long lines".
Every status reads as what the merge will do, never as done (`mergeStatus`): "Will merge automatically", "Needs your
decision", then the user's choice ("Keeping yours", "Keeping incoming", "Keeping base", "Combined", "Edited by you"; "Open in VS Code…",
"Resolved in VS Code" for merge tools): an icon in the list and a chip in the file's toolbar, with a short tooltip. Sides
are "Yours"/"Incoming" in a workspace and "Destination"/"Source" when merging into a server branch (`mergeLabels`), always
next to their branch. Copy stays short: labels name things, tooltips define them, no sentence restates what the page shows.

While two files or more wait for a decision a tool can open, the header's primary action is "Resolve N conflicts in
<tool>", or "Resolve N conflicts one by one" when they open in different tools (`ResolveRunControl`, ⇧⌘↩, `runLabel`,
`runMerger`): the files open one after the other, each in what it opens in (`planRun`, `RunStep`), once the one before is
saved and closed (`useResolveRun`, `resolveRun`). Its caret runs every file in one other tool, this once ("All in
Meld · 5 conflicts", `runPlans`, `allInLabel`), and holds whether a file closed unsaved asks before the next. The
carets never change the settings (`toolChoiceEntries`: picking a tool opens in it at once); Settings › Merge says
which tool each file opens in. Files the tool can't open (binaries, types it isn't for) are left
out and named in its tooltip. While it runs, a strip takes the status's place: a step per file, "Resolving 2 of 5 ·
app.ts in <tool>", Skip this file (closes it there) and Stop (Esc, confirmed while the tool has a file); while UnityYAMLMerge merges the file, "with UnityYAMLMerge", Skip and Stop stop it, and Esc needs no confirmation (`runStripWords`). The list marks
the file open and the selection follows it unless the user looks elsewhere, which never stops the run; files decided in
the app meanwhile are skipped, a file closed unsaved keeps "Needs your decision" and pauses the strip ("closed without
saving", Next file / Stop) unless the setting says to go on, and a tool that can't start stops the run with its reason.
A toast sums it up ("Resolved 4 of 5 in <tool>", "1 still needs you"; what UnityYAMLMerge merged apart, "Resolved all 3 conflicts: 2 with UnityYAMLMerge, 1 in <tool>") and focus goes to the first file still waiting,
or to Complete merge. With one file left, its own toolbar is the way.

A conflicting file is read-only. Its toolbar holds the file, its status and the ways out: "Resolve in <tool>"
(`MergeToolButton`, the file's own tool, a split button, primary while the file waits and the header offers nothing;
disabled during a run: the other tools found, each opening the file at once, this once, "Choose another app…" (added,
then opened), "Edit the text in the app" and the settings behind the caret), then "Keep Yours | Incoming | Both | Base" for the whole file (`KeepChoices`, `conflictChoices`;
Base, the version before either side changed it, only for a file that has one: not one added on both sides, and never when undoing a changeset, where `cm` takes the changeset undone as the base and keeping it would put the change back: `offersKeepBase`, `baseIsUndoneChange`; the same rule for every Keep base below) and Start over. In a narrow pane the controls wrap within themselves, the Keep choices under the tool's button, so none
is cut off. Below, short one-line views: "Conflicts" with the count left, then "Changes" (the destination now → after
the merge), "Yours", "Incoming" and "Base". Conflicts read as labeled blocks instead of conflict markers
(`conflictHunkCss` over Pierre's view): a header naming the destination's side with Keep yours / Keep incoming / Keep both
/ Keep base for that conflict (in a narrow pane just Yours | Incoming | Both | Base, a container query), its lines, the
source's label and its lines. The markers hold only the sides: the
automatic merge keeps each conflict's base (`ConflictDocument.conflictBases`), and the decision carries the bases of
the conflicts left, dropping each one decided (`decideConflict`), so a conflict's base is its own even where others
show the same sides. Text edited by hand or saved in a tool carries none: its conflicts offer no Keep base. While a tool has the file, a banner says so (Bring to
front, Stop waiting), its conflicts show without choices and the merge can't complete; a toast tells how it ended.
Editing the text in the app opens a banner with Done and Discard edits; the choice shows picked and "Changes" shows what
it produces. The text's right-click menu and Ctrl+G are a diff's editor's (diff.md "The code's menu"); the
conflicts' view has neither. Binary conflicts offer the versions to keep as cards, each side's and the base's (where
the file has one), and no merge tool; one whose versions render (3D models,
images: `rendersVersions`) also shows each side against the base and the base itself ("Choose | Yours | Incoming |
Base"), and a model's cards tell what each side changed since the base (docs/features/model-diff.md "In a merge").
Deciding often means looking at the versions in the artist's own app (two PSDs in Photoshop, two FBX in Blender): the
binary's toolbar holds "Open version" (`OpenVersionMenu`), a submenu per version (Yours, Incoming, Base when there is
one), and each card's menu (right-click, the menu key) its own version; both list "Open" with its default app, then
every app, "Choose another app…" and "Manage apps…" (`versionAppEntries`, over `openRevisionWithEntries`; no editor is
marked the default there). Nothing opens but on the user's pick. A
binary's versions (textures, models, scenes: up to hundreds of MB each) are read only while it shows (below); its
cards can be picked before their previews come, and when its versions can't be read, a card's icon says why. The
Incoming view resolves update conflicts with the same panel and run (in its update bar); a merge into a server branch
resolves its files the same way as a workspace merge. A file
that merges automatically is never edited; its menu only overrides it by keeping one version.

Once merged into the workspace, the page says so ("Merge complete", `MergeCompleted`) and leads to Changes ("Review and
check in"). Merged into a server branch there is nothing left to do there: the page goes back to where it was opened
from, and the progress card ends as the one toast, "Merged subtask into child_1 (cs:812)" (branches named as briefly as
tells them apart, `distinctBranchNames`), with "Show in Branch Explorer" (`completeMerge`). When someone checked in on
the destination while it merged, `cm` leaves the merge's changeset beside the new head: the page that merges it into the
branch opens instead (`followUpMerge`), with a toast saying why. The page reads its plan once (`MERGE_PLAN_QUERY`):
no refresh, not even the one after the merge, previews it again; only a directory decision changes it ("Directory
conflicts" below).

Complete merge goes on from the directory decisions applied (a copy of their state files, `runMerge`'s `decided`),
previewing the merge on them again first and stopping, with nothing merged, while a conflict has no decision. It
writes each conflicting file's decision into the workspace, after `cm merge`: the text
decided, or, keeping the incoming version or the base of a text file, the text the page read (`resolutionOf` carries
it when it writes back byte for byte, UTF-8); the incoming versions and bases of binaries and of text in other
encodings are saved by `cm` straight into the workspace (the item at the source's point or at the base's changeset,
`sourceVersionSpec`, `baseVersionSpec`), all of them with one `cm cat` per batch (`catBatchesOf`), in a process: the page never holds their
bytes, and keeping yours reads nothing. `cm merge` has no option to keep the base: the app writes it like any decided
text. Once `cm merge` ran, cancelling doesn't stop these writes: the merge is in the
workspace by then, so a version kept that can't be saved leaves its file as yours, and the merge's toast names it
("Merge applied, but 2 files still hold yours", `keptVersionNotSaved`). `cm cat` goes on after a problem: it prints a
`not found <spec>` line per revision it can't resolve, a purged line naming the file of each revision whose content
was purged (diff.md "A purged version"), and a line naming nothing per download that failed (`explainCatFailure`,
shared with `RevisionCat`). A failure with such an unnamed line is tried once more for the files
it didn't name, as saving a version again changes nothing; what fails again is worded as uncertain ("may not hold the
version you kept", `keptVersionMaybeNotSaved`). `cm merge --merge` can't take each file's decision in a workspace
(`--fileconflictsresolutionsfile` works only with `--to`), and `--keepsource` keeps every file's.
A merge into a server branch has no workspace to write in: `cm merge --to` reads every file's decision from a JSON file
(`--fileconflictsresolutionsfile`, written by `fileConflictResolutionsFile`): `{ "resolutions": [{ "path", "keep": "source" |
"destination" } | { "path", "resultFile" }] }`, by the path `cm merge` printed in the plan. A side kept, even an
incoming text the page read, is named, so `cm` uploads nothing for it; a decided text goes in a result file whose bytes
`cm` checks in as they are. The file names no base to keep, so a base kept goes in a result file too: its text as the
page read it, or its revision saved there by `cm cat` (one per batch, in a process) before `cm merge` runs, which a
base that can't be read stops with nothing merged. `cm` leaves both files alone; `runMerge`'s temp folder holds them
until it ends.

Merges hold thousands of conflicting files and changes. A binary never merges line by line, so its status is "Needs
your decision" before any of its versions is read: the preview's `cm ls` of the destination's tree names each
revision's type, and a destination revision `cm` keeps as `bin` makes the file a known binary (`destinationIsBinary`,
`isKnownBinary`; Incoming's update conflicts, by the incoming revision's type), with no command more, even if its bytes
would read as text: `cm`'s own merge doesn't merge it line by line either. Its three
versions are read only while the file shows, once the selection settles on it (`readsOnOpen`, `useFileConflicts`'
`openFile`, `useSettledValue`: holding ↓ through a folder of textures reads none it passes), in one batch. A file whose
destination is text may still hold a binary version: its versions are read, and their bytes tell, as for every text
file (`loadConflict`). Every other conflicting file's three versions load at once (`upFrontReads`: its status needs
its automatic merge), asked in the order the list shows the files, so the page knows sooner where it starts, watched by one observer whose results reach the page at most once a frame
(`useQueriesByFrame`, `watchQueriesByFrame`): `useQueries` rendered the page, and compared every query's options
again, for each version that answered, freezing it for seconds. Frames stop while the window is hidden, minimised or
covered, so results also arrive after `HIDDEN_HAND_OVER_MS` without one: a merge loading behind other windows keeps
merging its files instead of merging them all at once when the user returns. Where the versions come from: the base
and the source are read as the item at their changesets (`itemid:N#cs:M@repo`, `conflictedFilesOf`), in a few batched
`cm cat`s (ARCHITECTURE.md "Server budget": `RevisionCat`): 3,318 conflicting files cost 28 or 29 commands instead of
9,954, though the server still looks each item up on its own. The destination is read by its revision, which the
preview's `cm ls` of the destination's tree already named with its hash (`destinationRevisionId`,
`withConflictRepositories`): the workspace's file is read instead where it is that revision unchanged, as it mostly
is in a workspace merge (`WorkspaceCopies`), with no `cm` command at all. Each file merges once, when its versions
are in (`loadConflict`), and keeps its state while nothing about it changes (`buildStates`). The list's items come
from the plan alone (`buildMergeItems`), so they are sorted and laid out once; where each conflict stands is the
page's `MergeProgress`, which the rows, menus and detail read by key, so a status changing only draws again the rows
in view. The three-way merge (`diff3`) draws node-diff3's diff3 regions over Myers diffs of each side, whose time goes
by the lines changed (lockfiles repeat lines by the thousand). The list and Incoming render only the rows in view; the
file behind the selection follows it deferred, so arrowing never waits for a file to highlight. Conflicts, Base and
the hand editor follow the diffs' size rule (`syntaxHighlighting`), and Base (when big) and the hand editor render
only the lines in view.

### Merge options

The header's "Merge options" button (`MergeOptionsMenu`) opens a popover with what the merge offers
(`mergeOptionsOffered`); a merge offering nothing (a shelve with no conflicting files) shows no button. The button is
marked while any option differs from the default, and in a narrow header (under 960px, a container query) shows only its icon.
It sits after the button that resolves files one by one in a merge tool, which comes and goes as the contributor
changes: before it, the button and its open popover would move each time.

- **Conflicting files**: "Merge both", "Keep yours" / "Keep incoming" ("Keep destination" / "Keep source" into a
  branch: `contributorSegments`). Shown only when files conflict. It isn't sent to `cm`: it decides every conflicting
  file as its own "Keep" would (`contributorDecisions`, applied through `useFileConflicts`'s `decide` and `reset`), and
  "Merge both" starts the files the user decided over. The segment selected is what the files' decisions amount to
  (`contributorOf`), none when they differ; files open in a merge tool are left out, the tool settles them.
- **Ignore merge tracking**: applies changes again even if they were merged before
  (`MergeOperation.ignoreMergeTracking`, `cm merge --forced`). Only cherry picks and subtractive merges, of one
  changeset or a range, offer it (`offersIgnoreMergeTracking`): `cm` refuses `--forced` on a regular merge. A cherry pick with nothing to merge offers
  "Merge them again" (`offersMergingAgain`), which turns it on.
- **Common ancestor**: calculated, or a changeset chosen with the changeset picker (`MergeOperation.ancestorSpec`,
  `--strategy=manual --ancestor=cs:N`; `--ancestor` alone would cherry pick the interval from it instead). Only a
  regular merge offers it (`offersCommonAncestor`): a cherry pick, a subtractive merge and a range take theirs from the
  changesets they name, and a shelve's is its base.

Both request options are in `mergeSourceArgs`, so the preview and the merge get them, and in the plan's query key, so
changing one previews the merge again (`MergePage` holds the request) and starts the file decisions, the comment and
the choices over, since the files to merge can change. Only the options the merge offers reach `cm` or count as set
(`appliedMergeOptions`). A preview that fails with options offers "Merge
without options" (`hasMergeOptions`, `withoutMergeOptions`), and so does one with nothing to merge, as a chosen
ancestor can leave (`nothingToMergeAction`). Options last only for the merge on the page.

The official clients also offer manual conflict resolution, which opens the merge tool on every file. It isn't here:
the app never opens a tool by itself, and every file already offers "Resolve in" its tool.

### Directory conflicts

A directory conflict is applied as soon as it's decided, as the official client does, so the page always shows the
merge the decisions leave: keeping one side of a folder moved apart on both sides moves the files changed on both into
that side's folder, keeping one item of a folder added on both sides takes the other's conflicts out of the merge, and
keeping both brings the incoming one's files as changes to apply. `cm` can't merge a file conflict before the directory
conflicts are solved (`cm merge` refuses to, and the official client alike). Solving them
all only when the merge completes was dropped: the file conflicts the page showed were then those before any decision,
and their decisions went to paths a decision had moved.

- Keeping a side applies at once; Keep both applies once its name is confirmed (Apply, or Enter), never on each key
  typed: each decision makes `cm` calculate the merge again. Its name is one name, never a path, `.` or `..`
  (`isValidRenameName`, `canKeepBothAs`; the field says what is wrong: `renameNameProblem`); the main process refuses
  anything else (`assertDecisionValid`).
- "Do the same for the next N conflicts of this kind" (`applyToNextBox`, `applyToNextLabel`) decides, with the
  conflict, the undecided directory conflicts of the same type after it in the list (`nextOfSameKind`, over
  `directoryConflictsInListOrder`): the same type offers the same choices, so each takes the decision. The box shows
  only when one waits, starts unticked for each conflict, and is ticked before picking Keep yours or Keep incoming.
  Keep both never carries over (the box is off and disabled while it's picked): its name belongs to one item. All
  go in one request, the new decisions in list order after the others (`withDecisionAndNext`); the main process
  applies them one `cm` call each, as any decisions, and drops one an earlier one took out of the merge. The official
  client counts the other selected conflicts instead; the kind was chosen so the next ones never need a selection.
- The page sends its decisions in the order they were made with the new one after them (`useDirectoryDecisions`,
  `applyDirectoryDecision`, `withDecision`), and the main process applies them (`DirectoryDecisions`): one `cm merge
  --resolveconflict --conflict=N` each, a quick read that never merges (no `--merge`: `cm` returns before merging and
  the workspace isn't touched), on `cm`'s state files (`--mergeresultfile`, `--solvedconflictsfile`: `MergeStateFiles`).
  `cm` prints the merge calculated again, contributors included: that is the page's plan from then on. `N` is the
  conflict's place in the list `cm` printed last, found by its identity (`directoryConflictIdentity`), as `cm` numbers
  the conflicts left on each run. Decisions apply one at a time: while one applies, its conflict reads "Updating the
  merge…", every choice waits, and the merge can't complete.
- Each decision's state is kept in a folder of its own, a copy of the one before plus that decision: `cm` can't take a
  decision back, so changing one goes on from the state before it and applies again the decisions after it. A
  decision whose conflict an earlier one took out of the merge, or moved (a conflict inside a folder whose move was
  decided again is another conflict, by its paths), is dropped, and a toast says so
  (`droppedDecisionsToast`). Deciding a conflict the way it's decided already runs nothing (`isDecidedAs`).
- A directory decision moves file conflicts or reveals ones `cm` held back under it (a file changed on both sides
  that one side moved into a folder added on both is listed only once that folder is decided); none was seen to take
  one away, as a file changed on both sides is in both, and a decision only picks where an item goes or which of two
  keeps a name. So no decision on a file is lost to one.
- File conflicts can be decided before or after the directory conflicts, in any order: nothing is written until the
  merge completes, the list always shows the merge the directory decisions leave, and the merge can't complete while
  a directory conflict waits. The official client asks for the directory conflicts first because it writes each file's
  decision to the workspace as it's made.
- `cm` drops the conflict it resolves from the list it prints; one still listed means it resolved another (the list
  its number came from was out of date: someone checked in since the preview), and the decision fails ("The merge
  changed since it was calculated"). A decided conflict stays listed from the decisions, under the same key
  (`buildMergeItems`, `directory:<identity>`), with its decision as status.
- A file conflict keeps its decision when a decision moves it: the page keys it by its item in its repository
  (`fileConflictKey`), never its path, and sends its decision by the path the plan names now (`collectResolutions`).
  Its repository, destination revision and path in the destination stay those the merge read before any decision
  (`withConflictRepositories`' `known`, `FileConflict.destinationPath`): its new path may be one the destination's tree
  doesn't hold (`cm ls` of it fails), and its versions, named by `destinationPath`, aren't read again.
  A file conflict a decision reveals has no such listing: if its path isn't in the destination's tree either (a file
  the destination moved into a folder added on both sides, revealed where the source has it once the incoming folder
  is kept), `cm ls` names it as not in the tree, a line for each such path, while listing the others
  (`notInTreePaths`, which reads every line it printed). The others are listed again, and those it names in the
  source's tree, both at once, which tells their repository (an xlinked one's too) and whether they're binaries (the
  source's type standing for the destination's); its destination is read as its item at its changeset (`destinationVersionSpec`). Only after a decision, and
  only for the paths `cm` names: any other failure fails the decision. The failed listing shows in the command log, as
  every failed command does; it's expected there. Completing the
  merge takes them too (`DirectoryDecisions.runOn`), on the page's own decisions only, held while it runs.
- The first decision starts from the merge the page previewed (`DirectoryDecisions.previewed`), so the merge is
  calculated once more per decision, never twice.
- The page names its decisions with an id of its own; the main process keeps them in a temporary folder until the
  page closes (`discardDirectoryDecisions`), and a session that dies leaves it for the next start to delete
  (`removeLeftOverTempDirectories`).

#### Xlinks

- An xlink each side pointed to another changeset is a directory conflict ("Xlink changed on both sides"), read-only
  or writable alike. Each choice says where it points the xlink ("Points to changeset 2 of shaders@local",
  `conflictSideText`), read from `cm`'s spec of it (`xlinkConflictTargetOf`), never shown as `cm` prints it. Once a
  decision is applied, `cm` prints the xlinks still in conflict with their changesets' GUIDs instead of their numbers:
  the numbers are kept from the merge before any decision (`withDirectoryRepositories`, `XlinkConflictTarget`).
- An item under a writable xlink is in the xlinked repository, and deciding its conflict changes that repository. `cm
  merge` never says which repository a directory conflict is in, in any output (`--machinereadable`, `--xml`): the
  folder holding it tells (`conflictFolderOf`). The `cm ls` that lists the conflicting files lists those folders too,
  each one's `.` entry naming its repository (`readConflictListing`, `DirectoryConflict.repository`): with file
  conflicts no command more, else one per preview. A folder conflict's folder lists its items too, which are dropped.
  A decision lists none again: its conflicts are taken as the merge before it listed them (`withConflictRepositories`'
  `known`). A folder the destination's tree doesn't hold leaves the repository unknown and the conflict in the first
  group. The list groups the conflicts of another repository than the place's (`buildMergeItems`'
  `xlinkedRepository`).

Sandbox: `scripts/sandboxes/merge-conflicts.sh` (a folder moved apart on both sides holding a file changed on both, a
folder added on both sides, a file moved on one side and deleted on the other); `scripts/sandboxes/xlink-conflicts.sh`
(a read-only xlink changed on both sides, and a file and a read-only xlink in conflict inside a writable xlink).

### A merge in progress

A merge is in progress from the moment its page opens until it completes or the user closes it (`MergeInProgress`,
`navigationStore`). Checking something in the workspace meanwhile never loses it: another view, Back, or a page opened
on top of it (a file's history from its list) only set it aside. Its page stays mounted (`PlaceLayout`, keyed by the
merge's id), so everything decided, edited or read comes back as it was, and a run of a merge tool goes on while it's
away; its shortcuts and Back wait until it shows again (`usePageShown`). The sidebar holds the way back above the views
(`MergeInProgressItem`: "Merge /main/task", a dot, "In progress: Merge /main/task into your workspace" in its tooltip,
`mergeInProgressWords`), which shows the merge again over the view shown (`returnToMerge`), closing the pages that
view showed. It belongs to no view: the view it was opened over keeps only the pages under it when the user goes to
another view (docs/architecture/renderer.md "Views keep their place").

- Only Close merge (the page's ✕, `CloseMergeButton`, `closeMergeAsked`, confirmed) drops it. Completing it, or the
  page finding nothing it can do (nothing to merge, pending changes in the way), settles it (`mergeSettled`,
  `settleMerge`); leaving a settled merge closes it as any page. One that settles while set aside (it completed, or its
  plan came back, while the user was elsewhere) keeps its sidebar entry until the user has seen how it ended
  (`mergeAfterLeaving`).
- One merge at a time, as the official client: opening the same merge again (what is merged where, and the task:
  `isSameMerge`) goes back to it as it stands; another one asks first ("Start another merge?", `replaceMergeQuestion`)
  and replaces it.
- A merge belongs to its workspace (`MergeInProgress.workspacePath`): leaving the workspace, for the home screen or
  another workspace, ends it, since the workspace's screen closes with everything in it.
- What ends a merge from its page ends that one only (`closeMerge(id)`, `shownMergeId`): a merge into a server branch
  that completes, and "Resolve in the workspace instead", never close another merge the user started while it ran.
- Nothing is kept across restarts: the app stores nothing of its own about a merge. The official client reopens a merge
  it left half applied in the workspace, from a record `cm` keeps there; no `cm` command prints that record, and this
  app never reads `cm`'s files (ARCHITECTURE.md "`cm` owns its files"), so it can't yet.

### Stepping through conflicts

A conflicting file steps through its conflicts as a diff steps through its changes (diff.md "Moving through changes"),
with the same keys, ⌥↓ ⌥↑ and F7 ⇧F7 (`nextConflict`, `previousConflict`), and its arrows at the end of its view bar, "2
of 3" before them while a conflict is current, as a diff's (`ConflictNavigator`, on `useStepNavigation`); it opens at its
first conflict, "1 of 3", as a diff opens at its first change. The keys work
from anywhere in the file's panel, its views' segments included (`STEP_FRAME`), from the list and with nothing focused.
A conflict moved to comes a few rows from the top unless it's all in view, and lights up (`useConflictView`: Pierre
draws each one from its actions row down to its end marker). Every conflict shown is one still to decide: resolving one
with its header's choices (`resolve` in `ConflictHunks`) takes it out of the text and the count, and the next move goes
on to the one that took its place, or back to the one before it (`ConflictPlace`: the screen can't tell, with every
conflict in view). That holds until the view is scrolled more than a few rows away, however it scrolls (the shorter text
pulling it back at the end of the file doesn't count), or the conflicts change otherwise (started over, saved by a merge
tool). A binary waiting for the version to keep is one conflict; a file that couldn't be read has none, and its arrows
still go on. The arrows stay while the file shows, disabled once there is nowhere to go (no conflict left, no file
waiting around it): they never come and go. The views that are diffs (Changes, Yours, Incoming) keep their own arrows
through their changes, and the base none. But a file whose last conflict is resolved while it shows keeps the conflict
arrows over its Changes, with no label, until the user leaves the file: the next move goes straight on to the next file
that waits instead of through the changes the merge makes (`justDecided`, `LoadedFileDiff`'s `stepsThroughChanges`).
Started over, the file opens on its conflicts again (`rememberConflicts`).

Past the last or first conflict, the arrows go on to the next file's first conflict or the previous file's last, as
the list shows them, but only to the files still waiting for the user: those decided or merged automatically are
passed by (`conflictStepKeys`; the file shown stays among them, so the arrows know where they are once it's decided).
Directory conflicts aren't stepped to: they have no conflicts to step through. The diffs of a conflicting file go on to
the same files past their changes. Incoming steps through its update conflicts the same way. There are no first and
last conflict keys: Home and End are the list's, and the official client's "next unresolved conflict" is every move
here, since a resolved conflict is no longer one.

## Finishing a task

A task branch (`isTaskBranch`: one with a parent) is finished by merging it into its parent on the server: Branch ▸
"Merge to <parent> on the server…", or, on a clean workspace on the task branch, the next step Changes offers (below).
Both open the merge page with the task (`openTaskMerge`, the page's `task`: `TaskMerge`), and so
do "Merge to another branch on the server…" on a task branch and an open merge request's **Merge into main…**
(`openMergeRequestMerge`, into the request's destination rather than the parent: docs/features/merge-requests.md
"Merging"). Where the task merges is the merge's own `destinationBranch`; the task carries only its branch, the merge
request it was opened from, and the choices. The page then:

- starts the comment from the branch's ("Merge /main/t1: Add the login screen", `defaultMergeComment`), or from the
  merge request's title when opened from one, which it names under the comment, a link back to it ("Merge request ·
  Add login", `TaskMergeOptions`);
- offers, under the comment, "Mark your review as reviewed (“<title>”)" when the branch has a review the user is a
  reviewer of and hasn't marked reviewed yet (`canMarkReviewed`; its status beside it, a click opens it; the review
  stands for the branch among the branch's reviews, `reviewStandingFor`, read once as Changes reads them,
  `branchReviewsQuery`), and "Hide the branch afterwards" (`TaskMergeOptions`). Only a reviewer gives a status
  (docs/features/code-reviews.md);
- once merged, records the branch's merge requests into that destination Merged, then does what was picked, and
  remembers where the task landed (`finishMergedTask`), so Changes shows the finished task: where it went, "Switch to
  <parent>", "Start next task…", "Hide branch" (`FinishedTaskCard`). The merge that finishes it after its destination
  moved carries the choices made. The reviews are read once, at the end: the merge's own refresh leaves them out
  (`mergeRefreshScope`) and the writes on them refresh nothing of their own, so none reads the request back Open.

Its conflicts are resolved on the page, on the server, as any merge's. The header offers the workspace way too, "Resolve
in the workspace instead" (`ResolveInWorkspaceMenu`, `workspaceResolutions`): "Merge <parent> into <task> first"
(switches to the task when needed; resolve, check in, and merge the task again, clean) or "Merge on <parent> in this
workspace" (switches to the parent when needed; checking in finishes the task). Labels name the branches as briefly as
tells them apart, the tooltips in full. The changeset a moved destination left is only merged on the parent. A partial
workspace, which takes no merge, isn't offered the workspace way (`offersResolvingInWorkspace`).

### The next step, in Changes

On a clean workspace on a task branch with changesets of its own, Changes offers the task's next step as the first row of
its list (docs/features/changes.md "Nothing pending: the next step"; `useTaskNextStep` reads it, `taskNextStepOf` decides
which, `taskNextStepView` its buttons, `nextStepCardOf` its words), by the branch's merge request: the newest still to
merge (Open or Draft); a closed or merged one doesn't count.

| The branch has | Changes shows |
| --- | --- |
| no merge request (or only closed ones) | "Get subtask reviewed", "Open a merge request, or merge into child_1" (the link merges the task with no request; its tooltip says so), **Create merge request** (primary) |
| a draft | the title, "Draft: mark it ready when you want it reviewed.", **Ready for review**, Open |
| an open one, under review | the title, "Waiting for 2 reviewers" ("No reviewers yet") with their faces, Open |
| an open one, rework required | the title, "3 change requests to apply" ("Changes required" until its conversation is read), Open |
| an open one, reviewed | the title, "Reviewed and ready to merge.", **Merge into main…** (`mergeOfRequest`), Open |
| its head merged where it merges | the finished task (`FinishedTaskCard`): where it landed, **Switch to main**, Start next task…, Hide branch |

The row's title is the request's title's first line (cut short, whole in its tooltip with the destination), its icon
the request's state glyph, which names the state to a screen reader (`MergeRequestStateIcon`). The same row follows a
check-in's "Checked in cs:4". Under a list holding only files never checked in, the most useful action alone, quiet and
named whole ("Open merge request"; never its number: merge-requests.md "Its number"). Should the reviews fail to read,
the merge into the parent alone, as before merge requests (its tooltip says nothing of requests).

- **Nothing new shows until the reviews are read**: the merged check waits for them (`mergedCheckDestinationOf`), so
  Create never shows to turn into a request's line a moment later.
- **Nothing blinks out when the destination moves**: creating a request into `/main` from `/main/release/task`, or
  closing one, moves where the head is looked for; while that check asks, the previous answer stands for the same head
  (`keepsPreviousMergedCheck`, the query's `placeholderData`), so the step shows the new request at once.
- **The merged check follows the request's destination** (`mergedCheckDestinationOf`): the one still to merge, else the
  merged one (`currentRequestOf`, merge-requests.md "Which request counts for a branch"), else the parent. A merged request finishes the task through that same check, its
  changeset the merge link's; a request merged at an older head offers Create again, as the branch has new work.
- **The cost**: one `cm find` of the branch, one changeset (`limit 1`) per head and one merge link (`limit 1`) per head
  and destination. The branch's reviews are the read Changes already makes for the change requests a check-in applies
  (`branchReviewsQuery`, shared with the top bar), and a rework's count reads the conversation the check-in reads too
  (`conversationToRead`): opening Changes adds no command.
