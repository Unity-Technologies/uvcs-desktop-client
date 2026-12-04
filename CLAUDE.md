# Unity Version Control — Desktop

A fast, beautiful desktop client for Unity Version Control (Plastic SCM). Electron + React 19 + TypeScript, diffs by
`@pierre/diffs`, data by TanStack Query. It has no backend of its own: every operation is a `cm` command.

## Context

- **A long-term maintenance product.** Every decision must still be right in years: prefer the boring, explicit,
  well-named solution over the clever or quick one, and leave each file easier to change than it was.
- **Mostly changed and maintained by LLMs.** Write for a reader who arrives cold, with no memory of this conversation:
  the code, its names, its tests and `docs/` are the only memory. Name symbols in docs so they can be grepped.
- **Multiplatform: Windows, macOS and Linux, all first-class.** People use it on the three, so every change is
  designed, written and tested for the three, not for the machine it was written on. CI runs the tests on Windows
  (x64 and arm64), macOS and Linux: a change that passes only where it was made isn't done. The usual traps are in
  Conventions, "Cross-platform".

## Principles (the bar every change is held to)

- **Clean code — the most important principle.** Clean for humans *and* for LLMs. Names (files, classes, methods,
  vars) are precise and reveal intent. Methods are small and readable; files stay small — when something grows, split
  it into meaningful, cohesive pieces. No clever tricks, no dead code, no duplication. Optimize for the next reader.
- **Max UX.** Advanced UVCS usage (merges, shelves, switching with changes, xlinks, locks, code reviews) must feel
  effortless. Never drop the user into a terminal, editor, or UVCS jargon they didn't ask for.
- **Simple UI, powerful engine.** Complexity lives in the main process, never in the user's face. If a feature needs
  explaining, the design isn't done. Favor fewer, sharper features over more knobs.
- **Fast, reliable, beautiful** — UI *and* code, verified on screen, not in the diff (see "Seeing the app"). Two
  themes, one calm layout.
- **`cm` economy: protect the server.** `cm` is not `git`: almost every command is a network round trip to a server
  many people share. See "Every `cm` command earns its place".
- **Written for people.** Every text a person reads (pull request titles and bodies, release notes, commit messages,
  error messages, toasts, labels, docs) says exactly what it does for that reader, in plain American English, in the
  fewest words: the effect first, one idea, no comparisons they didn't ask for. Write it with the `writing-for-people`
  skill (`.claude/skills/writing-for-people`), then run it through the `humanizer` skill (`.claude/skills/humanizer`),
  which takes out the habits that make text sound machine-written.

## Read before changing code

1. `docs/ARCHITECTURE.md` — always. The rules every change respects, in short (layers, how a request flows, places,
   the server budget, reading `cm` output, safety, settings, the renderer's tiers), and where each one's details are.
2. The `docs/architecture/` doc of the layer you change: `running-cm.md` and `cm-output.md` for a `cm` call,
   `renderer.md` for the UI (`lists.md` for a list, a filter or a details panel), `main-process.md` for windows,
   errors, operations and start-up. Then the feature doc of the area you touch (`docs/features/*.md`). Both are listed
   at the top of ARCHITECTURE.md.
3. The code next to what you change, and its tests: they show the idiom to follow.
4. For Pierre's API (`@pierre/diffs`), the `pierre-diffs` skill (`.claude/skills/pierre-diffs`). The app highlights with
   Shiki and doesn't use Pierre's own highlighter, @pierre/highlights (why: `docs/features/diff.md`); its
   `pierre-highlights` skill is installed because the diffs skill links to it. The app pins one version of
   @pierre/diffs (package.json), so check what they say against `node_modules`; updating @pierre/diffs means
   reinstalling both skills from its tag (`pierreSkillVersion.test.ts` names the command) and re-applying the
   `localChanges` each `pierre-version.json` lists.

This file holds the rules and where to find things; ARCHITECTURE.md holds the architecture's rules in short, and
`docs/architecture/` their details and numbers. When they seem to disagree, the code and its tests decide, and the
doc gets fixed.

## Architecture in one screen

```
src/shared/    Types + the API contract (`UvcsApi`, `shared/api/<area>.ts`), events. No runtime deps.
src/main/      Electron main process: every `cm` call (`main/cm`, `main/services`), file system, watchers, windows.
src/preload/   Exposes `window.uvcs` (one invoke channel + events). Never changes for a new feature.
src/renderer/  React UI. Talks to main only through `api.<area>.<method>` (`renderer/src/api/client.ts`).
```

- **Adding a capability**: ARCHITECTURE.md "How a request flows" (domain type → `shared/api` → service wired in
  `createServices` → pure, tested `cm` helpers in `main/cm/` → a query or mutation in the renderer). What reads or
  changes the server takes the window's `Place` (a workspace, or a repository with none) and runs through `cmPlace`;
  only what needs the disk takes a workspace's path (ARCHITECTURE.md "Places").
- **`CmClient`** is the single entry point to `cm`. Never spawn `cm` any other way.
- **Renderer tiers**: `ui/` design-system primitives, `components/` domain-aware pieces shared by features,
  `features/<area>/` one folder per area, `lib/` pure helpers, `app/` the shell (navigation, palette, operations,
  refresh), `styles/` tokens and global CSS. A piece used by one feature lives in that feature's folder.

## Every `cm` command earns its place

Before adding or changing a `cm` call, answer these (the why and the numbers: docs/architecture/running-cm.md):

1. **Is it needed at all?** Can a result already read answer it (a list's `--format` fields, `BranchNamesCache`, the
   workspace info that follows `.plastic`, `cm status` already on screen)? What's already read is a shortcut, never a
   feature's only source: with nothing read yet, the feature reads it itself. Only local reads are free (the list is
   `LOCAL_COMMANDS` in `main/cm/repeatedCommands.ts`); everything else hits the server.
2. **One call for N things.** Never loop a command over rows, files, branches or ids, and never OR ids together. One
   `cm find`/`cm ls` with `--format` holding just the fields needed, filtered on the server (date, `limit`, owners).
3. **Shell or process?** By duration and cancellability, never by read vs write. Quick (reads, a label, a rename, an
   undo of a few files) → `query()`, a pooled `cm shell`: a process costs 100–150 ms before the command runs. Long,
   streamed or cancellable (update, switch, checkin, shelve, merge, sync, the slowest `find`s) → `execute()`: a
   workspace has two pooled sessions, and a command holding one for seconds stalls every read behind it. `query()`
   already sends a write that may run long (`runsLong`) to a process. Shell arguments can't hold quotes or newlines:
   multi-line text goes through temp files (`-commentsfile`).
4. **When does it run?** Only on an event, a settled selection (`useSettled`), a focus once stale, or an operation —
   never on a timer (the incoming check is the one exception). Immutable results use `IMMUTABLE_QUERY`, heavy lists
   that rarely change `SLOW_CHANGING_QUERY`, equivalent filters share one query key (`compactFilter`).
5. **How is it read?** A list, anything that grows with the repository or the workspace, is read as it arrives
   (`queryRecords`, `queryXmlElements`), never as one string; `query()` and `execute()` take only a small answer or an
   operation, whose ends they keep. Each command says which in `COMMAND_OUTPUTS` (ARCHITECTURE.md "Parsing `cm`
   output": "No list is one string").
6. **What does it refresh?** An operation declares what it `affects` (`refreshScopes.ts`); reads refresh nothing.
7. **Check it.** Watch the command log (⌘⇧L) while exercising the change and count the commands. Development builds
   warn `[server budget]` in the console when a server command repeats more than twice in ten seconds, and the smoke
   test fails when one step sends the same command line twice from the same folder.

## Safety

- **Secrets never show**: the command log, the log file, `CmError`s and console warnings hide passwords
  (`main/cm/hideSecrets.ts`). A new `cm` option carrying a secret joins `SECRET_OPTIONS`; never log, toast or store a
  credential yourself.
- **The renderer is untrusted**: keep `contextIsolation` and `sandbox` on, and give it capabilities only as typed
  `UvcsApi` methods, never a generic "run this" channel.
- **Nothing external opens by itself**: `cm` never opens a merge or diff tool, and background work never opens anything.
- **Never write to real data**: anything that writes (checkin, merge, delete, the sandboxes' scripts) runs only
  against a sandbox on a local server, never the user's workspaces or a shared server.
  The sandbox scripts delete and recreate their repository and workspace.

## Commands

npm (Node ≥ 22.18; `.nvmrc` pins the one CI builds with, and `.npmrc`'s `engine-strict` stops an install on an older one). The app downloads its own `cm` on the first run (docs/features/cm-runtime.md); sign in once with it or an installed
one. `UVCS_CM_PATH` runs another `cm`, and `UVCS_CM_BUNDLES_URL` downloads the app's own from another site.

```bash
npm run dev          # the app with hot reload
npm run build        # build into out/ (needed by start, app:debug and scripts/screenshot.mjs)
npm start            # the built app
npm run app:debug    # the built app with CDP on UVCS_CDP_PORT (9333 by default)
npm run typecheck    # main + renderer
npm test             # vitest, every src/**/*.test.ts and scripts/build/**/*.test.ts
npm run e2e          # the smoke test, every view of the real app against a fake cm, and the first run's setup screen, over a development
                     # build then a production one
npm run e2e:development   # the smoke test over the development build only: the one to run while working
npm run dist         # the installer for this OS, into dist/
npm run release      # dist, uploaded to the GitHub release (the Release workflow runs it; needs GH_TOKEN)
node scripts/perf/startup.mjs [--cm=real]   # after a build: median start-up times, cold and warm (header: options)
npm run cm:bump <version>   # pin the cm the app runs (cm-version.json), from the published bundles
npm run cm:check            # check the pinned bundles are still published as pinned
npm run cm:setup-check      # set the pinned cm up on this machine with the app's own code, as a first run does
```

**Done means** a pull request that passes the QA gate (see "Delivering work: a pull request"): `npm run typecheck`
and `npm test` pass (and CI, on every OS), the new code is tested (see "Tests are the quality gate"), the change is
seen working in the app (anything visible), a clean-context review has passed, and the docs say what's now true (see
"Docs"). There is no linter or formatter: match the surrounding code. Anything that touches startup, navigation or
many views passes `npm run e2e:development` too. Its StrictMode catches what the production build hides, and CI runs
both builds before a merge. The two builds differ only in whether the renderer bundles React's and its libraries'
development or production code, so a change to `electron.vite.config.ts`, or an upgrade of a library the renderer
bundles (React above all), runs the full `npm run e2e`.

## Seeing the app (Playwright)

For anything complex or that needs to be seen — UI, layout, diff rendering, themes, multi-step flows — drive the real
app; don't just trust types and tests. **Always use the `playwright-cli` skill** (`.claude/skills/playwright-cli`);
don't hand-roll Playwright calls. Build, start the app as a background process, attach, and stop it when done:

```bash
npm run build && UVCS_CDP_PORT=9333 npm run app:debug -- --background    # in the background
npx playwright-cli attach --cdp=http://localhost:9333    # then snapshot, click <ref>, screenshot, console
```

- **`--background` when you open the app on your own.** To check your work, launch it with `--background`: its
  windows show but never take the focus (`windowsStayInBackground`), so the person keeps working while you look.
  When the person asks to see the app, run it or try something in it, launch it without `--background`, as they'd
  open it. `npm run dev` and `npm start` never take it; the smoke test and `scripts/screenshot.mjs` always do.
- Check **both themes** and a narrow window, and that the console shows no errors (`playwright-cli console`).
- Check **a short window holding more than fits**: more items than the list shows, a diff longer than its pane. Scroll
  every list, panel and diff to its end. Sandboxes are small: a page cut off with real data looks fine with theirs.
- Try it **big** when what you built can grow: a history of thousands of changesets, a branch diff touching
  thousands of files, tens of thousands of branches. Sandboxes are small, and a list that felt instant in one showed
  nothing for a long while on a big repository. So see it work at that size, on a big repository the person names
  (reads only: "Safety") or a sandbox grown to it, and say what you saw under the pull request's "How it was
  checked". lists.md's "Something shows at once" and "Big lists render only the rows in view", and running-cm.md
  "Server budget" say how to build for it.
- Check a **development build** too, where StrictMode mounts every component twice (ARCHITECTURE.md "Effects survive a
  second mount"): `npx electron-vite build --mode development`, then `npm run app:debug` (`-- --background` when on
  your own); or, only while the person watches, `npx electron-vite dev --remoteDebuggingPort 9333` and attach. A production build alone hid a crash of the model diff.
- Parallel agents: a distinct `UVCS_CDP_PORT` and `-s=<session>` each.
- One-shot screenshots: `node scripts/screenshot.mjs /tmp/shot.png open:<workspace> key:Meta+3` (steps in its header;
  it prints renderer errors as `[renderer]` and `[pageerror]`).
- Sandboxes on a local server: `scripts/sandboxes/*.sh`, one per case a feature has to show (a branch topology, every
  kind of move, merge conflicts, code reviews, 3D models, textures, xlinks…); each script's first lines say what it
  builds and how to run it, and the feature doc of its area names it. `demo.sh` builds a small game project for any
  screenshot.
  `scripts/perf/soak.mjs` catches leaks.
- `UVCS_RENDERER_PLATFORM=win32` (or `linux`) previews another OS's shortcuts, copy and layout from a Mac (the page
  only: the menus and window frame stay the Mac's).

## Tests are the quality gate

No one remembers why the code is the way it is: each change is made by an agent that arrives cold. The only thing
that stops a new task from breaking an old one is the test suite, so it must be a faithful indicator of the product's
quality: **if the tests pass, the app works as specified**. Test what matters, not everything.

**Every new or changed piece of code ships with tests**, at the level where it can break:

- **Logic**: parsers, argument builders, layouts, filters, selection, anything that decides. Every branch that encodes
  a decision, and the edge cases the real world sends (empty, huge, Unicode, CRLF, xlinks, Windows paths).
- **Contracts between layers**: what a service asks `cm` (which commands, how many, `query()` or `execute()`) and how
  it reads the answer, with output shaped exactly as `cm` prints it; what crosses IPC (`UvcsApi`, events); what an
  operation refreshes (`refreshScopes`, query keys). `cm` is faked with `fakeCmClient` (see "`cm` output is
  synthetic"). Most services have no contract test yet: add one for the service you change.
- **Interactions**: flows across modules, including their failure paths: a switch with changes (shelve, undo,
  switch, bring; a failure puts the changes back), a menu builder serving every place, a shortcut reaching its command.
- **Specs**: a rule written in `docs/` deserves a test that enforces it; a rule for the whole repository may become a
  static test, when it clears the bar in "Rules the tests enforce" below. A bug fix starts with a test that fails
  without it.
- **Every case the feature names**: each case a feature's doc (`docs/features/`) names, or its sandbox script builds,
  has a test (code moved unchanged, a texture unreadable, a conflict on a directory). A case the sandbox shows and no
  test covers is the bug that ships.

**Don't test** what the type checker already proves, pass-through code, the libraries' own behavior (React, TanStack
Query, Pierre), or implementation details (private helpers, call order nobody relies on). A test should fail only
when something a user or another layer relies on changes; one that breaks on every refactor is noise.

**A component decides nothing.** Components (`.tsx`) aren't unit-tested (vitest runs `*.test.ts` only, and component
tests can't reach Pierre's shadow DOM, layout or canvas, where the risk is), so every choice made from data lives in a
pure `.ts` module, or a hook built on one, with its tests: which state or case shows (empty, identical, error, too
large), which items, labels and counts, what is enabled, ordering and filtering, sizes and positions, keyboard and
selection. The component maps that result to JSX and wires events; only presentational conditionals stay (`open &&`,
a class from a prop). The idiom: `diffBodyOf` (`features/diff/viewer/diffBody.ts`) names what the diff viewer shows,
and the viewer only switches on it. What's on screen is verified with Playwright.

**Super fast.** The number of tests doesn't matter; the time they take does. The suite runs after every change, so
it must take seconds, not minutes. A test never needs UVCS infrastructure: no
`cm` installation, server, account, network or real workspace.

- **Each test takes milliseconds**, about 100 ms at most locally: CI's runners are much slower and vitest fails a test
  after 5 s (why: docs/features/updates.md "CI"). A scale test counts its work (see "A performance guard counts work")
  on thousands of items, not hundreds of thousands, unless the size itself is the claim and a comment says so; a limit
  a test reaches is passed in small (`DiffReviewStore`'s); a file's one-time load goes in a `beforeAll`
  (`warmUpPierre`). The timeout is never raised.
- **Test each layer with the input it takes, not the layer below.** A view that shows 10 branches gets 10 branches
  built in the test; it never asks a server for them.
- **`cm` output is synthetic**: to test a parser, write the output as `cm` prints it (`--xml`, `--format` records,
  `CommandResult` lines) as a string in the test, or with `main/cm/testing/cmOutput` (`formatOutput`, `recordsOutput`,
  `foundLine`, `statusHeader`...); never run `cm`. Code that runs `cm` gets `fakeCmClient` (`main/cm/testing/`): it answers from
  such strings, records the commands it was asked and how (`query` or `execute`), and fails on any other. A workspace
  that changes as `cm` would is `playAlongWorkspace`, built on it. The `cm shell` protocol itself is tested against
  `main/cm/testing/fakeCmShell`, a script that answers like `cm shell`.
- **The smoke test** (`npm run e2e`, `scripts/e2e/README.md`) drives the built app over a fake `cm` and a temp
  workspace: startup, every sidebar view, every kind of page, the palette, Settings, a theme switch; it fails on
  renderer errors and on any `cm` command the fake doesn't know. A view that starts running a new command teaches it
  to the fake (`scripts/e2e/fakeCm/answers.cjs`); a new view is one line in `smoke.mjs`'s `VIEWS`, a new kind of page
  one in its `PAGES` and a step that opens it. It stays a pass through the views plus what only the real app shows;
  what a module decides is a unit test (its README, "What belongs here").
- **The renderer's fakes** are in `renderer/src/testing/`: `fakeWindow` (`window.uvcs`; `fakeApi` answers the calls a
  test declares and fails it on any other), `fakeDialogs` (confirm and prompt), `operationOutcome` (the toasts, where
  the window went, the views refreshed), `queryProbes`.

**Never flaky.** A test that sometimes fails teaches everyone to ignore failures. Fix its cause at once; never retry,
skip or loosen it.

- **No real time**: no sleeps or waits for a duration. Use `vi.useFakeTimers()` and advance them; pass clocks, ids and
  random sources in instead of reading `Date.now()` or `Math.random()` inside the logic. A performance guard counts
  work, never time (`shared/testing/`: `countedReads`, `countCharactersRead`, `countCalls`).
- **Await outcomes**: await the promise or the event that means "done", never poll against a timeout.
- **Isolated**: each test builds its own state (new instances, its own temp folder under `os.tmpdir()`, which the run
  already points at a private folder: `vitest.tempDirectory.ts`), no mutable module state, mocks restored after each
  test. Tests pass alone, in any order, and in parallel.
- **Same on every OS**: build paths with `path.join`, don't assume `/` or `\n`, sort before comparing what has no
  order. An expected path is built the way the code builds it (`join`, `normalize`), never written out as `/a/b`
  when the code under test uses the OS's own separators: Windows CI runs every test. Code that decides per OS takes
  the platform (and the environment) as input, so one machine tests all three. The paths and the platform a test
  gives the code agree: paths built with `join` (or a real temp folder) go with `process.platform`; a fixed platform
  (`'win32'`, `'darwin'`) goes with that OS's paths written out (`'C:\\Work\\game'`). A helper that defaults to a
  fixed platform while its paths come from `join` passes on the machine it was written on and fails on Windows CI.
- **Precise assertions**: compare the result that matters (`toEqual` on the value), not snapshots of large objects.

### Rules the tests enforce

Static tests keep the load-bearing rules of the whole repository: colors only from the tokens, the renderer's tiers,
no ORed ids, every shortcut in the registry, `cm` never opening a tool, and more. `docs/rules-the-tests-enforce.md`
lists each one with its rule. When one fails, fix the code, or extend the test with the reason a place is an
exception; never work around it.

A new static test earns its place the way a `cm` command does. Add one only when it is clearly worth it: a rule many
changes could break, checked simply, in milliseconds, by a test that stays easy to keep. One that would catch a rare
case, or cost time on every run, isn't added: a unit test next to the code, or the review, covers it. A new static
test joins that list.

## Conventions

- **Code style**: TypeScript strict, no `any`, single quotes, semicolons. `@shared/*` for shared imports.
  One component, hook or concept per file, named after it.
- **Comments explain *why*** (a `cm` quirk, a Windows code page, a Pierre workaround), briefly, naming the symbol or
  command involved. Don't strip existing rationale when moving code.
- **Cross-platform**: macOS, Windows and Linux are all first-class (Context). For each change, think through what
  each OS does differently: paths, processes and how they start, file names, line ends, keyboard, menus, where apps
  live. Platform differences go through small pure helpers that take the platform (`lib/platform.ts`,
  `shared/windowChrome.ts`, `formatShortcut` in `lib/shortcuts.ts`, `Whereabouts` in `main/system/apps`). Watch path
  separators and drive letters, CRLF, NFD names on macOS, Windows' console code page, `.cmd` launchers and
  32,767-character command lines (docs/architecture/running-cm.md "How `CmClient` runs a command"; code pages:
  cm-output.md "Parsing `cm` output"). What can't be run here is tested with each
  OS's own input (its paths, its tools' output), and `UVCS_RENDERER_PLATFORM` previews another OS's UI.
- **Copy**: plain words, short. Labels name things, tooltips define them, no sentence restates what the screen shows.
  UVCS terms only where the user already uses them (branch, changeset, shelve); never `cm` output or flags. Error
  messages say what happened and what to do next. All of it is written with the `writing-for-people` skill, then the
  `humanizer` skill (see "Written for people", in Principles).
- **UI building blocks**: reuse before inventing — `ListWithDetails`/`DetailsPanel`, `ItemRow`, `FilterBar`,
  `menuWords`/`groupedMenu`, `openDialog`/`confirm`, `runOperation`. Shortcuts only through `shared/shortcuts/shortcutRegistry.ts`.
  Colors, motion and focus only through `styles/tokens.css`.
- **Links (`uvcs://`)**: what a user looks at and would share can be linked to: an object, a page, a view, a file and
  its lines (docs/features/deep-links.md holds the grammar, how links open and where they're copied). A change that adds
  or moves something linkable keeps links in step in the same change: a new view gets its link name (`LINK_VIEWS`,
  `LINK_VIEW_IDS`), a new page decides what a link to it names (`pageLinkTarget`, whose switch won't compile without it)
  and how one opens it (`linkNavigation`), a new object's menu copies its link (Copy ▸ Link, its `*CopyTexts`); a page
  or view that moves updates where links lead. Links only open things, never run an operation, and the links people
  already shared keep opening: the grammar only grows (`parseLink`'s older shapes stay).
- **Own config**: the app keeps its settings in its own store; it never writes to or keeps reading the official
  Desktop client's config, only imports well-known values once, on the first run (`importLegacySettings`;
  ARCHITECTURE.md "Own config"). Nor does it read `cm`'s own files (`.plastic/`, the config folder): it asks `cm`
  (ARCHITECTURE.md "`cm` owns its files").
- **Where a setting is kept**: what costs a click to set again (a width, a fold, a sort, a filter, a view or diff
  option) stays in the window's storage (`localStorage`); what the user built up, Settings' choices, and anything kept
  per repository, workspace or server go in the app's settings (`AppSettings`, `RepositorySettings`, `ServerSettings`),
  changed one value at a time by the main process (ARCHITECTURE.md "Where a setting is kept").
- **Dependencies**: every package is a `devDependency`, because electron-vite bundles what the app runs into `out/`
  (`electron-builder.yml` ships no `node_modules`). Prefer none: a new one must do what a small module can't.
- **Generated, never edited**: `out/`, `dist/`, `*.tsbuildinfo`, `node_modules/`.
- **Releases own the version**: the Release workflow bumps the last release tag's version and pushes only the new
  tag (main's `package.json` isn't kept in step); never bump it by hand. The app updates itself from those releases
  (`docs/features/updates.md`).
- **Code signing**: the Release workflow has macOS and Windows built and signed in the private
  `uvcs-desktop-client-release-signing` repository (Unity's signing runners serve only private repositories), which
  uploads them to this repository's release. This repository holds no signing secret (`docs/features/updates.md`).

## Commits: let the history tell the story

Commit like a careful human. The history should show *how* the work happened.

- One logical change per commit. If the message needs "and", split it.
- Commit small and often. Keep commits layer-specific (model, service, UI, tests, docs, config).
- Never mix machine changes (renames, formatting, dependencies, generated code) with human changes.
- Test first: commit the failing test, then the fix (on working branches only, never on `main`).
- A refactor commit stands alone, with no other change, and keeps the tests green.
- A commit message says what the user can now do or see, in the product's words, not which files changed ("The
  Branch Explorer keeps the user's place when it is laid out again …"). Changes to docs or tooling say what they
  change in a short line. Plain words, by the `writing-for-people` skill.
- **Public text says what changed, never why internally.** The repository is public: commit messages, branch names,
  pull requests, comments and docs never mention internal reviews, approvals, requests or tickets (Legal, Privacy,
  security, compliance), nor the reasoning they gave. Say what the user can now do or see, and what the code does.
- A branch is named for its work: `<kind>/<topic>` in kebab case, where kind is `feature`, `fix`, `refactor`,
  `tests`, `docs`, `perf` or `chore` (`fix/palette-apostrophe`, `refactor/main-services`). An agent whose worktree
  came with a generated name (`worktree-agent-a571eb…`) renames it first: `git branch -m <kind>/<topic>`.
- Parallel agents each work in their own git worktree and branch (`.claude/worktrees/`, ignored). Don't squash or
  rewrite history unless the user asks: the real path is the story.

## Delivering work: a pull request

The only way work reaches `main` is a pull request on GitHub. `main` takes nothing else: never commit on it, merge
into it or push to it locally, not even a "verified" branch. An agent's job ends with a pull request that passes the
QA gate, not with a merge. These steps are for every agent, whatever the tool (`AGENTS.md` points other tools here).
A Claude Code hook refusing local writes to `main` was tried and dropped: GitHub's branch protection already refuses
them on the server, and reading shell command lines cost more to keep right than it saved.

1. **Branch first.** Before the first edit: `git pull --ff-only` then `git switch -c <kind>/<topic>` in the main
   checkout, or rename a worktree's generated branch (see "Commits"). One task, one branch, one pull request. A
   feature built in several steps is still one pull request: each step on its own branch from the feature's branch
   (`<kind>/<topic>-<step>`), merged back with `git merge --no-ff` (the history keeps the steps) once its tests, app
   check and clean-context review pass; the feature's pull request still gets its own review (step 4). A change
   users will see: decide its release note's picture now (the `release-notes` skill, "Pictures"), since a "before"
   can only be taken before the change.
2. **Build it** in small commits (see "Commits"), adjusting every place the change reaches: callers, other views that
   share a component, menus, shortcuts, the e2e fake, the docs.
3. **Verify it yourself**: `npm run typecheck` and `npm test`; the smoke test when it touches startup, navigation or
   many views (which build: "Done means"); anything visible seen in the app with Playwright (see "Seeing the app":
   both themes, a narrow window, a development build, a clean console).
4. **Have it reviewed in a clean context.** Give the reviewer's brief (`.claude/agents/reviewer.md`; in Claude Code,
   the `reviewer` agent) to a fresh agent or session that didn't write the change, with the branch, its folder, what
   the change is for, how you verified it, its release note (written now, with the `release-notes` skill: step 6)
   with its pictures' paths, or the skill's row that made it none, and the pull request's title and body as drafted.
   A fresh context sees what the author's can't. The reviewer only reads: it runs no tests, builds or app, since step 3
   and CI already do. A subagent that can't start agents of its own stops after step 3 and reports its branch, folder,
   verification, release note, pictures' paths, and drafted pull request title and body; the agent that started it
   runs the review, then resumes it (Claude Code: `SendMessage`) to do steps 5 and 6, or does them itself.
5. **Apply the review**: fix every must-fix and what's worth it among the rest, in new commits; re-run step 3. If the
   fixes went beyond small, review again. A finding you decline gets one line of why in the pull request.
6. **Open the pull request**: `git push -u origin <branch>`, then `gh pr create` with the template filled in
   (`.github/pull_request_template.md`): the behavior before and after, how it was implemented (the approach, the
   pieces named, the `cm` commands, the alternatives dropped), behavior changes beyond the goal, how it was checked,
   what the review found and what changed for it, the docs. **The title says exactly what the pull request does**,
   as an order with its effect (the `writing-for-people` skill's "Pull request titles" holds the rule), and nothing in it names an internal review or approval ("Public text says
   what changed", in Commits). The title, the body and the release note are written with the `writing-for-people`
   skill, then run through the `humanizer` skill.
   **Every pull request carries its release note**, written with the `release-notes` skill: the `## Release note`
   section, `### New:`, `Improved:` or `Fixed:` and a title, then a short description, or `None:` and why users have
   nothing to read. It is written for users, in the app's words, never the code's; the rest of the body is for
   reviewers. **Pictures**: the skill decides whether the note gets one, which kind and how it's framed; a change
   visible in the app whose note needs none still shows reviewers one screenshot of the outcome under "Behavior with
   this pull request" (a sandbox, the light theme), or a short GIF when a still can't show it. Reference each where it
   goes and attach it with `gh pr create --attach` (`gh` 2.99 or later; the skill says how); never commit them. The
   Release note check fails a pull request with no note (`readReleaseNote`) or a picture out of place
   (`misplacedPicture`).
7. **Stop there**, and report the pull request's link to the user, with what to try in the app for anything visible.
   A person approves and merges it: don't approve or merge it yourself. Comments on the pull request are answered
   with new commits on the same branch, never a force push; a conflict with `main` is solved by merging `main` into
   the branch, never by rebasing it.

Only when the user asks you to merge it: `gh pr merge --auto --merge` puts it in the merge queue, which tests it on
top of the latest `main` and joins it with a merge commit, never squashed or rebased; never update a branch just to
merge it (docs/features/updates.md "CI"). Once the user says it merged, remove its worktree (`git worktree remove
<folder>`) and branch.

## Docs

- `docs/` describes how the app works **now**, never its history. A change that alters behavior, a `cm` quirk or a
  convention updates the relevant doc in the same commit.
- Rules every change must respect go in `docs/ARCHITECTURE.md`, in short; their details and numbers in the
  `docs/architecture/` doc of their layer. One area's rules go in its `docs/features/*.md` (create one when a new area
  has rules the code can't show, and list it at the top of ARCHITECTURE.md). Name the
  symbols (`inCmPathForm`) so they can be found. Say each rule in one place and point to it from the others.
- Record why an obvious alternative was rejected when it was tried, so it isn't proposed again.
- No figure the next change makes wrong: how many tests there are, how long a run takes, what a folder holds when
  nothing keeps the list in step. Point to where it's found instead (the folder, each script's header). A list a rule
  keeps in step stays (ARCHITECTURE.md's tables of docs, the static tests' list), a fact true of one version names that
  version, and a measurement that explains a decision stays, with how it was measured.
