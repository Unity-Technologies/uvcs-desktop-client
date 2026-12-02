# Branch Explorer and branch switcher

`features/branchExplorer` (layout in `model/`, drawing and hit tests in `canvas/`) and the branch switcher. The view
(`BranchExplorerView`) wires pieces that each own one concern: the history filtered and laid out (`useGraphLayout`),
the search (`useGraphSearch`), the keys (`graphKeyboard`), what Enter and a double-click open (`openSelection`), and
the canvas it drives through `GraphCanvasHandle` (`graphCanvasHandle`).

Sandbox: `scripts/sandboxes/branch-explorer.sh` (a realistic branch topology).

## Scale

Repositories reach ~280k changesets and ~20k branches. Layout packs branches into rows with a binary search per row
(`placeLanes`); a frame draws only what reaches the screen (`lanesAcross`, `mergeLinksAcross`), and what it asks of
every branch on screen is measured once per layout (`graphExtent`, `roomBeforeNextLane`, `nextColumnOnRow`). Guards
count that work (`countCalls`), never time it.

## Canvas

The world is drawn relative to a per-frame origin near the screen (`OriginPen`, `draw.pen`, the
world transform carrying the origin in doubles) and bands only as far as the screen, so the canvas, which keeps points in
float32, never sees the millions of px of a whole history (jagged circles and pills zoomed in otherwise); hit tests stay in world doubles.
A link is hit within 6 px of the line itself, along every curve of its path (`distanceToCurve` cuts each into pieces of 8 px at most, however long),
in screen px when zoomed out.

## Merge links

A merge link must never read as a branch's own line. Branches own right angles and their colors: a band's parent
line, and the elbow down from its base changeset. Merges own slants, arrowheads and a glow:

- **Shape** (`mergeLinkPath`): a steep link is the S-curve (`linkCurve`). Once it reaches `SHALLOW_RATIO` times farther
  across than up or down, or joins two changesets on the same row, the S-curve would leave its source flat and arrive
  flat, running along both bands under their parent lines, its arrow pointing against theirs. Such a link leaves its
  source on a slant, runs flat through the free strip beside the destination's row on the source's side (`runY`:
  `RUN_ABOVE` under the captions of the row above, `RUN_BELOW` under the destination's own; level rows take the strip
  above), and comes onto the destination on a slant. It crosses bands only across them. Merges sharing a source run
  together and split off into each changeset. A route with right-angled corners was tried: it read as a branch start.
- **Color** (`GraphPalette.mergeLinks`): one per kind, whatever branches the link joins: `--graph-merge-link` (green)
  for merges and intervals, `--graph-cherry-pick-link` (violet) for cherry picks, `--status-deleted` (red) for
  subtractive merges, each 3:1 on the graph. Single cherry picks and subtractives are dashed, intervals dotted
  (`mergeLinkDash`). Taking the source branch's color made a merge look like that branch's line; a neutral gray was
  tried and dropped.
- **Glow** (`mergeLinkGlow`): every lit link glows faintly in its color, strongest at the line and fading out over
  `GLOW_REACH` in `GLOW_LAYERS` faint layers, with no hard edge. A gap of the background, solid at the line and fading
  out over `GAP_REACH`, lies between line and glow, so the link reads as passing over the bands and lines it crosses.
  Links of one color glow as one shape (`glowingPathsByColor`), so a bundle of merges sharing a route glows once
  instead of piling up, and every gap is one shape too, drawn before any line: a link's gap never cuts through another
  link's line. The glow and the gap fade out zoomed out (`glowAtZoom`, `gapLayerAlpha`), where they only fattened the
  line; on a dark graph the glow lightens what is under it (`screen`) and is stronger, as a faint tint on near-black is
  lost. Links that recede while searching get neither. Merges in progress glow as the others do.

A link is emphasized (wider, opaque, glowing more) while its source or destination is hovered or selected, and while
the pointer is on the link itself (`hoveredMergeLink`). Lines are drawn receded first, then lit, the emphasized last
(`inDrawingOrder`), so a hovered merge stays on top of the others sharing its run.

## Display options

What the graph draws is the user's: the display options (`GraphViewOptions`, kept with the view's preferences in
`useBranchExplorerPreferences`) open from the button beside the zoom controls (`GraphNavControls`) and from the View
menu's "Display options…" (`openBranchExplorerOptionsDialog`), which lists them as `GRAPH_VIEW_OPTION_GROUPS` does:
branches (their bands, full names or only the last part, `shownBranchName`; one color each or the accent's,
`withBranchColors`), links (branch starts, merges) and changesets (labels, comments, avatars). Each option reaches the
drawing as a `DetailLevel` gate (`detailLevel`), and a hidden thing is also out of the hit tests (`HitOptions`), so
nothing invisible answers the pointer. A cut name keeps its tooltip with the full name.

### Advanced filters & format

The display options' second tab (`ExplorerRulesTab`) holds the advanced rules (`ExplorerRule`), kept per repository in
the app's settings (`RepositorySettings.explorerRules`; `useExplorerRules`, `setExplorerRules`), since a condition names
that repository's branches and owners. A repository's settings are kept by its GUID, so a rename made anywhere keeps
them. While the window reads it they read as none, and the rules tab and the Position entries wait for it, so nothing
written from that empty copy replaces them (ARCHITECTURE.md "Settings survive renames"). The tab's decisions live in
`model/ruleList.ts`: the empty state and the Filters and Formats sections (`ruleTabBody`), the kinds' names
(`RULE_KIND_LABELS`), the Add menu (`ADD_RULE_GROUPS`),
how a row reads (its description, with its kind, condition and relatives under it: `ruleRowTitle`, `ruleRowDetail`),
how the list changes, and when an edited rule can be saved (`ruleDraftProblem`). A rule opens in its own dialog
(`editExplorerRule`), stacked on the options.

- **Inclusions and exclusions** keep only the branches an inclusion matches, without those an exclusion matches (an
  exclusion wins), each with the relatives it takes along (`EXPANSION_OPTIONS`: child and parent branches, branches
  merged into them or they were merged into). They reach the graph as `keptByRules` (`branchesKeptByRules`,
  `filterGraph`), apart from the quick filters, and unlike those they can hide the workspace branch: the user wrote
  them. Their order changes nothing.
- **Formats** color the branches, changesets or labels they match with one of `BRANCH_HUES` (`ruleColors`), applied
  in order: a later format colors over an earlier one, so only formats move up and down (`moveRule`). The two
  built-in formats, branches with pending merges and the workspace branch, have no condition.

A condition is a `cm find` condition, as the user writes it. Every enabled rule with one asks the server once per
distinct question (`ruleQueries`: the same condition twice, or the same rules in another order, is one query) through
`matchRules`, one `cm find` each, only while some rule asks one; the tab reads the view's own query (`useRuleMatches`),
so opening it asks nothing more. A condition `cm` refuses fails only its own rule: the row shows `cm`'s error
(`ruleError`) and the other rules still apply. A disabled rule stays in the list and asks nothing; once no rule asks
a question, no earlier answer colors or hides anything (`shownRuleMatches`). A rule's find has no date range or
`limit`, since it must hold for everything the graph may draw; it prints one field per object matched (`matchRules`).

"Apply these rules" turns a repository's rules off without losing them (`setExplorerRulesOn`,
`RepositorySettings.explorerRulesOff`): while off, the graph applies none (`useAppliedExplorerRules`), so nothing is hidden or
colored and no rule asks the server anything, and the tab dims them until they're turned back on. With no rule, the tab shows
no switch, so adding the first one turns the rules on (`addingTurnsRulesOn`).

### Changeset colors

The display options' third tab (`ChangesetColorsTab`) gives each person picked a color their changesets take
(`UserColors`, `model/userColors.ts`). People keep their color in every repository, so the list is the app's settings'
(`AppSettings.changesetColors`), not a repository's. "Add people" offers whoever made a changeset in the loaded history (`historyAuthors`) and has no color
yet, by name (`usersToAdd`); each one added takes the first of `BRANCH_HUES` no one has (`withUsersAdded`). A
changeset's color is its format rule's, else its author's, else its branch's: the authors' colors go under the rules'
(`changesetUserHues`, `withUserColors`). "Color changesets by who made them" turns them off in the window's repository
alone and keeps the list, as "Apply these rules" does (`setUserColorsOn`, `useAppliedUserColors`). With no one colored,
the tab shows no switch, so adding the first person turns the colors on there (`addingTurnsColorsOn`). The tab reads
the view's own history query, so opening it asks the server nothing.

## Date range

The date chip is every view's (`DateRangePicker`, docs/architecture/lists.md "Time range"). `historyRead` sends its
`sinceDate` and `untilDate`, and `whereClause` bounds the changesets, merges and labels with them. Branches are read
whole, as always; `relevantBranches` keeps those created within the days, at the user's midnight. Days that ended
before today aren't read again when the window comes back, since they can't change (`historyRead`'s
`rereadOnFocus`). A reveal from another view stretches the picked days to the target's day rather than dropping them
for a preset (`nextRelaxation`).

## Loading

While the history is read, the canvas's pane shows the date ruler and a few branches drawn with the graph's own
measurements (`graphSkeletonShapes`, from `canvas/geometry`), pulsing as every skeleton does, beside a blank details
pane: nothing is selected until the graph is in (ARCHITECTURE.md "One layout from the first frame"). With nothing to draw the
panes stay: "No matching branches" where the graph goes when the Branches filter hides every branch, and "No history
in this range" in the details pane (in the graph's while the details are closed).

## Keeping the place

Only the first graph opens on the home badge (else the newest history).
Every later layout (filters, hidden branches, only relevant changesets, new history) keeps one thing where it was
on screen (`keepPlace`, as the official client does): the selection or the home badge while on screen, else the
changeset nearest the middle, else the nearest ancestor still drawn of one on screen (a "+N" node holds its
changesets); with nothing to hold on to, and for "Go to the workspace" when the workspace isn't drawn, the newest
end (`newestEnd`). A running glide (a reveal) is left alone. While the newest changesets are off screen to the
right, a small solid button on the right edge glides back to them.

## Moving branches

The user can move a branch to another row: a branch's menu has Position (`branchPositionEntries`), with Move up, Move
down, Move to the top and Move to the bottom, and the keys `graphMoveBranch*` (⌘↑ and ⌘↓, with ⇧ to the top and bottom;
Ctrl off Mac) move the selected branch, or the branch of the selected changeset. A move is a pin (`BranchPin`: the
branch's id and the row it asks for, `movedBranch`), so it lasts while history grows. Pins are kept per repository in
the app's settings (`RepositorySettings.branchPins`, `setBranchPins`), because a branch id means nothing in another one.
`placeLanes` places pinned lanes first, the one moved last first, each on the first free row from the one it asks for.
Their children follow below them, but a child moved itself may sit above its parent. Rows nothing ends up on close,
and pins of branches not drawn are ignored; pins are never pruned, since a branch deleted later is just not drawn. A
pin's row counts the branches drawn when it was made: under another filter it lands on the first free row from that
number, so a move to the bottom stays at the bottom.
`branchMoves` decides which moves are offered: none up from the top row, none down for a branch alone on the last
row. Reset position (`withoutPin`) puts one branch back where the layout places it.
With several branches selected (or changesets of several branches, for the keys: `keyboardMoveLanes`; a changeset's
menu has no Position, for one or several), Position and the keys move them all as one: `movedBranches` moves each in
turn, the lowest first, so they keep their order and end next to each other at the top or the bottom. None passes
another: to the top or the bottom one already there is pinned with the rest, and one row up or down a branch with no
room stays, with the selected ones stacked against it. `branchesMoves` offers a move when any of them can make it,
and Reset positions puts them all back. Reset all positions… asks first
(`resetAllPositions`), then clears the repository's pins. The reset has no key: ⌘⇧C, the one the official client
uses, copies a link here. The view keeps the selection where it was on screen as the layout changes ("Keeping the
place"), so the moved branch stays in sight.

## Timeline

An overview strip over the graph (`timeline/GraphTimeline`), `TIMELINE_HEIGHT` (68 px) tall above the date ruler, as
wide as the graph's pane. Hidden until the user shows it, then remembered with the view's preferences (`showTimeline`).
One name, "Timeline", everywhere: the header button beside the details toggle ("Show timeline" / "Hide timeline",
`TimelineToggleButton`, pressed while it shows), the Branch Explorer's View ▸ Timeline, the palette, ⌥⌘T (Alt+Shift+T
off the Mac, where Ctrl+Alt is AltGr: `graphTimeline`) and the app's View ▸ Branch Explorer Timeline, which needs the
view's name there. They all run one toggle (`timelineToggle`); the command, `branchExplorer.timeline`, is registered by
every place (`usePlaceCommands`), and from another view it opens the Branch Explorer with the Timeline shown. It slides
in only when the user shows it, never when the view opens with it or mounts it again (`slidesIn`,
`useTimelineSlideIn`); while the history loads, the skeleton keeps its place (`GraphSkeleton`).

It shows only what the graph loaded and draws (the same range and filters), and asks `cm` nothing.

- **The axis is the canvas's** (`timelineAxis`): the whole graph, changesets in column order, squeezed into the strip,
  `TIMELINE_INSET` px in from each end: room for the whole house at the newest end, ring and shadow included
  (`HOUSE_REACH`). So the viewport is a frame of its own width wherever it goes (`viewportFrame`).
  A calendar axis was tried and dropped: the frame grew and shrank as it moved.
- **The curve is smooth activity** (`activityCurve`): for each column, the changesets within a window of its time
  (`activityHalfWindow`: ±1 h for a week, ±12 h for three months, ±3.5 days for a year, growing with the range), as a
  rate over the part of the window inside the loaded history (the ends would sink otherwise), a mean per pixel, a
  Gaussian blur (σ 3 px) over the history's own pixels (`historyPixels`), scaled to the 98th percentile. It is drawn
  through a point every `CURVE_STEP` px joined by a Catmull-Rom spline as cubic Béziers (`timelineCurves`,
  `smoothPath`), so it reads as a line rather than a staircase of pixels. A count per day over the day's columns was
  dropped: flat mesas with cliffs. Under it, in the accent, the share of the user's changesets or the people filter's
  picks (`shareOwners`, which also names them in the hover card: "yours", one person picked by name, "by the people
  picked"), sampled as the curve is and never above it, nor thinner than `SHARE_MIN_HEIGHT` where they have one. A "+N" node's changesets count at their own
  times and in its column (`timelineHistory`, `changesetsInColumns`).
- **The frame** is a rounded box (`FRAME_TOP`, `FRAME_HEIGHT`) around the curve: an accent outline over the faintest
  accent wash (`--accent-wash`), a 3 px halo (`--accent-soft`) at half strength that turns full while the frame is
  hovered or dragged, and nothing dimmed outside it. Dragging it pans (`viewportPannedBy`), dragging an edge zooms the canvas
  with the other edge fixed (`viewportWithEdgeAt`, within `MIN_ZOOM` and `MAX_ZOOM`). Under `FRAME_LINE_BELOW` px it
  is a line with a handle on top; from `FRAME_EDGES_FROM` px its edges have grips, shown while it is active
  (`frameShape`, `timelineDrawing`'s `frameActive` and `grips`; the sizes in `timelineGeometry`).
- **Marks** (`timelineMarks`): labels as ticks under the baseline in the label color (`--label-mark`, at 3:1 on the
  strip), 2 px wide and 6 px tall (8 px merged), since 1.5 × 5 px read too thin (`LABEL_TICK_WIDTH`), those within `LABEL_MERGE_DISTANCE` of a
  tick's first label one slightly taller tick (`labelTicks`); the house, the graph's own home badge (`drawHomeBadge`,
  with a shadow, `--badge-shadow`), on the curve at the workspace's changeset, or at its pending changes past every
  changeset with its ring dashed, as the graph moves its badge there (into the curve where it is tallest, under the
  search ticks, the frame's outline over it), or pinned at the left with "‹" when the workspace is older than the range
  (`homeMark`, `homeSpots`); /main's newest changeset as a diamond; the selected changeset as a pin (none where the
  house stands) and the selected branch's lifetime in its hue (`branchLifetime`); search hits as ticks along the top,
  one per pixel (`hitTicks`); more than `GAP_MIN_DAYS` without changesets as a slanted break mark across the baseline,
  the longest of those closer than `GAP_MARK_SPACING` (`timelineGaps`). Merges into /main have no mark: they repeated
  the curve.
- **The axis's dates** name days (short ranges) or months where they begin, each 4 px after a hairline there (the
  first, the range's start, has none), those that would run into the one before or be cut by the right edge left out,
  a month in another year than the date before it with its year (`axisLabelCandidates`, `spacedAxisLabels`).
- **Pointer** (`timelineTargetAt`, `timelinePress`; the frame answers only where it is drawn, not over the axis's
  dates): a click glides the canvas there and brings the row it lands on into
  view (`viewportAtColumn`, `clickedColumn`: a label tick to its newest label, a gap to where history resumes); press
  and drag scrubs (`viewportForDrag`); after a drag the landed row comes into view (`viewportAfterDrag`). The wheel
  pans the canvas, with ⌘ or Ctrl it zooms (`timelineWheel`). Hovering an empty spot shows a dashed frame where a
  click would land (`ghostFrame`), and every target has a card (`timelineCard`): the hour, day or week under the
  pointer (`bucketSize`) with "N changesets · M yours · K merged to /main" (K: changesets on /main a merge landed on,
  each once; cherry picks and subtractive merges aren't merges into it) and its labels; the frame's dates, zoom and
  changesets on screen; home (with its pending changes), gaps, labels and hits their own.

What a frame draws is placed by `timelineDrawing`; `drawTimeline` only paints it, with the strip's measurements in
`timelineGeometry`. Everything is measured once per layout (`timelineHistory`: each date parsed once, sorted for binary
searches, `sortedSearch`), share and width: never per frame or pointer move. Guards count the searches and parses
(`countCalls`).

## Search

The search field finds changesets by number, comment or author, and branches and labels by name (`searchGraph`), left
to right; everything else fades. Next and previous match (Enter, Shift+Enter) step through the hits, the first landing on
the changeset a number names (`steppedHitIndex`). Once the query typed last stays put for `FIRST_HIT_PAUSE_MS` (keyed
by its `generation`, so a query typed again waits its own pause) and the graph has searched it, the graph goes to its
first hit as next match would (`graphSearchState`, `useFirstHitArrival`). It does so once per query: the query stops
waiting when it went there, when the user stepped first, or when it settled on a laid-out graph with nothing found. So
neither stepping nor a refresh that changes the hits pulls the view back to it, and clearing the field never moves it.
Only a graph not laid out yet keeps it waiting.

## Selection

A click selects what it lands on, alone; Ctrl+click (⌘ on macOS, `isModPressed`) adds it to the selection or takes it
out (`selectedOnClick` in `graphSelection.ts`). A selection holds one kind only, changesets, labels or branches
(`groupOf`): Ctrl+clicking another kind starts a new one, and a merge link or the pending changes always select
alone. The last one picked leads (`leadOf`): the keyboard moves from it and collapses the selection to it, and the
graph keeps it on screen as it is laid out again. One selected or several, each is drawn in the accent, the
selection color of the whole app (`selectionHighlights`): no second color tells a first and a second apart, since
what acts on two changesets orders them by id (`intervalMenu`).

A label is selected as itself, whether clicked, right-clicked, found by the search or shown from another view (the
Labels view, a `…/labels/<name>/-/branch-explorer` link: `selectionOfHit`). Its chip wears the selection, a soft halo
and an accent border (`isChipSelected`, a chip counting it among those that didn't fit too), and its changeset only the
soft halo, without the ring (`changesetSelectionMark`'s `labeled`), and its comment in the selected text color: it
shows where the label is without reading as a second thing picked, so the label is plainly what the menu, the details,
the following window and Copy ▸ Link are for. While no chip is drawn (zoomed out, or labels hidden: `labelsDrawn`), the
changeset wears the whole selection, as it is all that can show it.
Selecting the changeset as well was dropped: the details, the menu and links would then have two candidates, and a
label is one object, as in the Labels view. The keys walk on from the label's changeset, as from a changeset, and
select changesets; a merge into it lights up as for its changeset, and the graph keeps it in place.

A right-click on something selected keeps the selection (`selectedOnContextClick`), and its menu is the lists' menu
for all of it (`graphMenu`'s `selectionMenu`): two changesets get their diff, more get none; branches get Hide and
Delete for all; labels get Delete for all and the diff of two. A right-click elsewhere selects that first and gets
its own menu: the pending changes' opens Changes, a merge in progress' goes to its source changeset. What has
no actions (a "+N" node, three changesets) opens no menu, never an empty one (`GraphCanvas`'s `onContextMenu`).
The keys that act on one object (Enter, Shift+Enter, M) act on the lead and leave it alone selected,
so the graph shows which (`onLead` in `graphKeyboard.ts`); the menu key (Shift+F10) opens the whole selection's menu.
Several selected keep only what the graph still shows once it is laid out again (`selectionsLaidOut`), so a branch
just hidden or deleted leaves the selection. The details panel and screen readers say how many are selected (`severalSelected`) instead of one
object's details.

## Pending changes

While the workspace has changes under version control (private files alone
don't count), they show as the changeset they will become, as the official client draws its checkout changeset
(`layoutGraph`'s `pending`): a dashed, empty ring counting them, in the column past every changeset on the
workspace's branch (its band reaches it before rows are packed), with the home badge moved to it and a dashed line
back to the loaded changeset, arching over the band when the branch went on without the workspace. Each merge in
progress (merge, cherry pick, subtractive, intervals) is a dotted link into it in its kind's color. They come from
the pending changes already read (`cm status` names a change's merges only in its record's last field, which
`PendingChangesReader` joins as `Merge from 58, Cherrypick from 3 to 7`, read by `mergeLinksOf`), so nothing is asked of the server and the watcher refreshes them;
the history is laid out again only when the pending changeset appears, goes or changes what it draws, never re-read.
Hovering tells what it holds; it is selected like a changeset (its details: the changes, what they are on, the
merges in progress, Open Changes, also Enter and a double-click), and the arrow keys stop at it as the next changeset
of its branch, End as its last (`movedSelection`). "Go home" and the first view go where the home badge is (`homeTarget`): the pending changes, else the
band of a branch without changesets the workspace is on, else the loaded changeset.

## Branch switcher

Groups and orders branches like the official Desktop client (`branchSwitcherGroups`): /main by its
well-known GUID, the workspace's recent branches, then the rest newest first. Recent branches live in the app's settings
(`recentBranchesByWorkspace`, by workspace GUID): every switch puts its branch first (`SettingsStore.rememberRecentBranch`:
five at most, never /main, as the official client keeps them). The first run takes the official client's from its
`plasticgui.conf`, once (`importLegacySettings`, ARCHITECTURE.md "Own config"); the app never writes that file.
Each row shows its branch's review chip, if it has one (docs/features/merge-requests.md "Where a branch's merge
request shows").
