# Model diffs

How the diff shows 3D models (`features/diff/viewer/model`): an FBX, OBJ, glTF or GLB that changed is shown as the
image diff shows a texture, in 3D, with what changed told as Unity will take it. A Unity project's models break it in
ways no picture shows (a model 100× too big, a GameObject renamed under the prefab overrides that pointed at it), so
the panel matters as much as the view.

## Reading a model

`toFileContent` (main) keeps a model's bytes by extension (`FileContent.model`: `ModelBytes`, its `ModelFormat`), up
to `MAX_MODEL_BYTES` a side (100 MB: a character with its takes runs 50-150 MB as FBX); past that, `tooLarge: 'model'`.
OBJ, `.gltf` and ASCII FBX are text too, while small enough to diff (`MAX_TEXT_BYTES`): they get "Code | Model"
(`RepresentationSwitch`, remembered per extension, rendered by default), and unsaved edits typed into the text are
parsed and shown (`renderedEdits`). No `cm` command is added: a model is read by the same `cm cat` (or disk read) as any
file.

The renderer parses in a worker (`model.worker`, through `modelWorkerSession`: one worker for the app's life, the
main thread when it can't start), once per version's bytes (a `WeakMap` on them), and gets back plain data:
`ParsedModel`, its arrays transferred. The bytes are copied to the worker, never transferred: the content cache keeps
them. A 2M-triangle FBX takes about 1.7 s to parse and 0.3 s to sum up, never on the UI thread.

`parseModel` reads through three.js's loaders (`FBXLoader`, `OBJLoader`, `GLTFLoader`), and corrects them where Unity
reads a file otherwise:

- **Nothing outside the file loads** (`noTextureLoading`): every texture goes to one handler that records its file
  name (`ParsedModel.textures`) and loads nothing, and every other URL becomes an empty one; only `data:` and the
  loader's own `blob:` URLs (the file's bytes) read. It is also what lets the loaders run without a DOM. A glTF's
  images held in the file go there too (`texturesNamedOnly`, a GLTFLoader plugin): its own image loader decoded them
  in full in the worker, for nothing.
- **Materials as the file defines them** (`fileMaterialsOf`, `ParsedModel.materials`, `ModelMesh.slotMaterials`):
  each material once, by itself and not by name (a glTF's may all be unnamed), with its color, opacity, alpha mode,
  sides, and the texture each map names: an FBX's by the paths it stores (`readFbxTextureFiles`, by the Texture
  object's id that FBXLoader sets as `texture.ID`, ASCII and binary), a glTF's by its image (`gltfTextureSource`). They
  change nothing the diff tells: only the Materials look reads them.
- **Names are the file's**: FBXLoader renames nodes for its animation bindings (`Hand L` becomes `Hand_L`); the
  file's name, which is Unity's GameObject's, is in `userData.originalName` (`fromThreeObject`).
- **Units and axes as Unity converts them** (`fbxProperties`, `fbxAxes`): FBXLoader ignores `UnitScaleFactor` and turns
  a Z-up file by -90° on X whatever its front axis. The FBX's global settings are read from its bytes (ASCII or binary
  property records), the loader's turn is taken back, and the whole axis system (up, front, coord, each with its sign)
  is converted (`axisConversion`); units become metres (`unitScale`: an FBX in centimetres is 0.01). Unity's X mirror
  (right-handed files become left-handed) is applied to the numbers told (`unitySpaceOf`), not to the picture: Unity's
  left-handed camera over mirrored coordinates shows what three's right-handed one shows of the file's own
  (`viewerSpaceOf`). FBXLoader also sizes a camera of the file from `window`, which a worker hasn't
  (`withCameraWindow`).
- **OBJ line elements are dropped** (`withoutLineElements`): OBJLoader turns an object with any `l` into lines only,
  losing its faces; Unity imports the faces.
- **An FBX older than 7.0 says so** (`oldFbx`, by the binary header's version or ASCII `FBXVersion`): FBXLoader reads
  FBX 2011 (7.0) and later, while Unity still imports older ones. Some files FBXLoader can't read at all (it throws in
  `buildSkeleton` on a skin whose bones it can't place, or on content of an old exporter in a 7.x container, as
  BoatAttack's `Renegade.fbx`): they show "Couldn't display this model", a known limit of the loader.
- **A glTF that needs more than its bytes says so** (`gltfNeed`): a buffer in a `.bin` beside it, or Draco or meshopt
  compression, which the viewer has no decoder for (`modelReadFailureWords`).
- **A skin leaning on a joint it hasn't is unreadable** (`leansPastSkeleton`, checked by `fromThreeObject`): a vertex
  weighted to a joint index past its skin's joints, as a broken glTF export can write, would make three read a bone
  that isn't there each time it draws, places or picks the mesh. It shows "Couldn't display this model" instead.
  FBXLoader numbers the joints from the skin's own clusters, so a sound FBX can't carry one.

Checked against Unity 6000.3's own import of six real exports (Blender's, a Z-up one among them): sizes and centres
match to the centimetre; Unity's `Renderer.bounds` only differ where a node is rotated, as they box a box.

## What a version is (`modelSummary`)

What Unity would show of one version: each node by its path under the model (`Armature/Hips/Spine`, as
`transform.Find` and animation curves take them; siblings of one name keyed apart with ` #2`), its world matrix and
bounds in Unity's space, and each mesh's triangles, material slots, blendshapes, bones and attribute fingerprints.

- **Vertices about as Unity counts them** (`countUniqueVertices`): the corners that share every attribute weld into
  one, normals within `NORMAL_WELD_STEP` (exporters write split normals with float noise). Unity's own count also
  splits vertices for the tangents it computes, so it differs by a few percent; the strip's tooltip says "about".
- **Material slots are those some triangle uses**: Unity makes submeshes only of those (a file declaring 17 materials
  Unity shows as 14).
- **Fingerprints** of each attribute's exact values tell what changed without keeping both versions' arrays. The
  triangles are hashed as sets (`triangleSetsOf`: each on its own, whichever corner it starts from, the hashes summed,
  linear and without allocating), as a re-export lists them in another order and Unity reorders them anyway: by winding,
  by corners alone (faces flipped) and with each one's slot (faces painted with another material). `placedPositions`
  (where the vertices end up in Unity's space, to 10 µm) tells a mesh whose vertices were shifted to stay in place (a
  pivot moved, a new parent) from one whose shape changed.
- **Where a vertex is, is where it is drawn** (`placedPositionsOf`): through its node, or, skinned, through its bones
  at rest as its file bound them (`bone's world × inverse bind × bind matrix`). The bounds, the size in the strip and
  the Differences mode's measure all read it, so a weapon bound upright and held across by the rest pose is measured
  across, as Unity shows it.

## What changed (`modelChanges`, `nodeMatching`, `modelChangeWords`)

`matchNodes` pairs the versions' nodes as Unity binds them: by name under the matched parent; then, among siblings left
over, by likeness (the same mesh, the same transform, the same children's names; a tie tells nothing, but the one
leftover of a kind on each side is a rename); then by name anywhere (moved to another parent). Children of a renamed or
moved node are matched under it, so renaming `Arm_L` is one rename, not every bone under it removed and added.

`modelChanges` tells, risks first (`isRisk`):

- **The whole model**: resized (with its units as the cause when they changed), turned (around X, Y or Z when it is),
  moved off its pivot. Told from what every matched mesh agrees on (their placement, or where their geometry went for
  meshes still made the same way), never from the overall bounds, so adding a backpack isn't a resize and subdividing
  a rock isn't a move. A resize must grow every axis alike: a sculpted ledge is a shape change. A mesh's placement
  (`MeshSummary.placement`, `restingPlacementOf`) is its node's world, or, skinned, where its top-most joint carries
  the bound mesh: a skinned glTF turned or scaled from above its skeleton is told so, and one whose mesh node alone
  turned (which places nothing) isn't. The top-most joint, not the heaviest: it carries the whole skeleton and
  repainting weights doesn't move it; a rest pose turning it reads as the whole model turned, as Unity shows it. Where geometry went is told by rigid meshes: a skinned
  one goes where its bones hold it, so a bone whose rest pose moved is told as that bone, not as the model moved off
  its pivot. A skinned mesh made the same way must still agree, so a hat scaled or moved beside a body that stayed is
  no whole-model change.
- **The hierarchy**: renamed, moved, removed (once, at the top of what went), added; nodes moved, turned or scaled on
  their own; a node's pivot moved (the node moved, its geometry stayed; not told of a skinned mesh's node, whose
  pivot skins nothing). A unit change made up for in the root's scale
  moves nothing in Unity and isn't listed.
- **Material slots**, model-wide as Unity remaps them by name: renamed (a name gone and another come in the same slot
  of the same mesh), removed, added; a mesh that uses another of the model's slots.
- **Each mesh**: triangles (and nothing else then: a rebuilt mesh changed everything), shape, triangulated differently
  (the same vertices joined into other triangles, a flat cap split along other diagonals: no shape change, which would
  read as a sculpt), faces flipped (the same triangles, some turning the other way), faces that use another of its
  slots, normals, UVs, lightmap UVs (lost is a risk: baked lighting needs them), vertex colors gained, lost or
  repainted, skinning, blendshapes renamed, removed, added or resculpted under their names.
- **Takes** (Unity's clips are cut from them by name): renamed (one gone and one of the same length come), removed,
  added, of another length; and, at the same name and length, keyed differently, with the nodes it moves differently
  ("Animation Run changed: Hips, Leg_L, Tail and 4 more", parents first): the view shows it only once the take plays, so
  the panel says where to look. Keys are compared track by track (`takeTracksOf`, in steps of `KEY_STEP` so a
  re-export's rounding is none), a blendshape track keyed whole (glTF) blendshape by blendshape (a cubic one's values
  apart from its tangents) and a weight that stays 0 not at all: a blendshape added to a mesh adds a 0 weight to every
  take, which changes none. **Textures** the file's materials name (where materials aren't told, below) and the images a
  glTF holds (`gltfFileImages`: by name, their bytes fingerprinted, never decoded), each row framing the meshes whose
  materials map them (`MeshSummary.textures`); and an image held in the file whose bytes changed under its name
  ("Texture Leaves changed", which the materials can't tell and no file of its own shows). Known limits: an image the
  file leaves unnamed is named by its place (`image 2`), so one removed before it renames it; two images of one name
  compare as one. The **up axis**, the **exporting app** (all a re-export with nothing else changed tells: the panel
  says "Nothing Unity imports changed" when there's nothing at all).
- **Materials as Unity resolves them** (`materialChanges`, worded by `materialChangeWords`), compared from both
  versions' plans (`planVersion`'s `resolved`, "Materials" below), each slot both versions have (a glTF's materials,
  keyed by their place in the file, paired by name instead, and only where both files name one material so:
  `pairedSlots`; its images held in the file are compared by their place here, their names and bytes in **Textures**
  above): where it takes its material from (Unity's default; a project's `.mat`, by its GUID, one of the same name
  elsewhere named by its folder, a registry package's in `Library/PackageCache` named the package's; the model's own; a
  remap to a material the project hasn't: Unity's missing material, a risk), and, for the same material, its base map,
  normal map, base color (as the Inspector shows it, `#RRGGBB`), alpha (opaque, cutout, transparent), alpha cutoff,
  opacity (in whole percents, as told), sides and the base map's tiling and offset; and a texture it now uses that the
  workspace hasn't (a risk; one it lacked before isn't news). Each version's materials are read where it is (its point,
  "Materials" below), so a `.mat` the diff changed is told too. They're told with the Materials look off too, from the
  very reads the look makes (one query each, shared): only for versions whose materials may resolve differently
  (`materialsMayDiffer`: their slots' sources or their lookups differ, the points themselves aside; or a diff's side
  before undoes a change to a `.mat`, an image, an `.mtl`, the `.meta` of one of those, or the model's own `.meta`; a
  script's `.meta` names nothing a material reads), so a re-export that changed no material reads nothing, and never
  decoding a texture. The two sides of a committed diff are always at two points: comparing them listed the model's
  folder for every model diff opened, the look off, to tell nothing. A history's and a last change's two points, whose
  changes aren't known, are compared with the look on only. Waiting for the look to resolve them was rejected: a change
  is a change, and the reads are the disk's, or listings of the point shared by both sides; a GUID the project lacks
  reads the project's index once, as the look would. They're not told (`materialChangesOf` is null) without a workspace,
  for a version with no path in it, no point (`AssetsPoint`), or whose `.meta` read failed (`comparableVersions`), or
  when the workspace couldn't answer for a side (`answerStateOf`): a find that failed, a file the disk refused to check
  (only `ENOENT` and `ENOTDIR` say a file isn't there: `foundFile`), or a GUID not found that can't be told missing
  (`UnityAssetsAnswer.guidMisses`: a model outside a Unity project, as in a package's own repository, or in a project
  without a `Library`, never opened in Unity on this machine, "The project's index" below). Then the file's own list of
  textures named (`textures`) stands in, and where the materials may have changed (`materialsMayDiffer`) a note says
  they weren't compared and why ("Materials not compared": open the project in Unity once on this computer; the
  project's files couldn't all be read; the model isn't in a Unity project; `materialsNotComparedOf`), so the panel
  never says nothing changed. Where they can't be resolved at all (no point to look them up at, as a merge's versions,
  or no Unity project) and both `.meta` files were read (`settingsRead`: one that failed may remap a slot), the file's
  own materials stand in (`fileMaterialChanges`: each named slot's base color where it shows, a glTF's under its base
  map too, alpha, cutoff, opacity, sides and tiling; which textures it maps is the textures' row), and told, they need
  no note; where they are told, or being read, it goes, as the materials say which textures Unity uses (`whatChanged`).

`changeRows` words them for the panel, with the line on why a risk matters in Unity, and folds three or more of a kind
(`FOLD_FROM`: "Added 6 bones") into one row listing them; material rows count slots ("3 slots now transparent"), and
a missing texture once however many slots use it; a material's row frames the meshes that use its slot
(`meshesUsingSlot`). Lengths read in the unit that suits them (`formatLength`).

## The view

One `ModelRenderer` per viewer draws on one WebGL canvas, only when something changes (`requestRender`: a gesture, a
mode, a look), never on a loop. A resize draws at once (`ModelRenderer.setSize`, only when the canvas's pixels change:
`canvasSizeChanged`): sizing a canvas clears it, and the ResizeObserver runs after the frame's animation callbacks and
before paint, so leaving that draw to `requestRender` painted a cleared canvas at every step and the view blinked.
Disposing it frees the GPU's memory at once (`forceContextLoss`), as stepping through
files makes many viewers, and lets go of everything it drew, so nothing still holding the canvas keeps the scenes: the
canvas's listener goes, and three r186's one DFG lookup texture, which every renderer that drew a standard material
listens to (and so kept every renderer ever made, with its scenes, a few hundred megabytes a pass over six models),
is released (`sharedDfgLutOf`, remembered from the first frame that drew it: disposed, every renderer's listener
detaches; one still drawing uploads it again).
`sharedDfgLut.test.ts` pins three's revision, so an upgrade checks it again. So each renderer gets a canvas of its own (`useModelRenderer` puts it in and takes it out):
a canvas whose context was lost hands that lost context to the next renderer, which three can't start on, as
StrictMode's second mount showed. Where WebGL can't start at all (no usable GPU, the browser's limit of contexts), the
pane says "Couldn't start the 3D view", not the window's error screen. What changes every frame (a playing take's skeleton) is
written into the buffers it has (`writeAttribute`), and a side replaced frees its own (`disposeSide`). The model worker
answers every request, a failure too ("Couldn't compare these surfaces"): no view waits for good. Each version is a scene of its own (`buildModelScene`: its hierarchy, a material per slot shared by the meshes drawn alike (`SceneMaterials`), a
wireframe twin sharing the geometry) under one camera (`orbitCamera`), laid out per mode (`layoutOf`). A model of
thousands of parts turns at the display's rate (3,000 meshes in Split: 33 ms a frame before, 17 now), as a frame does
only what changes:

- **Only a take moves a node** (`nodesTakesMove`): every other node, and every mesh under its node, keeps the matrix it
  was built with (three's `matrixAutoUpdate` off, the side's scene's too), so a frame doesn't compose thousands of
  matrices that never change. A track that reaches its node through another moves every node.
- **Meshes drawn alike share their materials** (`SceneMaterials`): one clay material per slot name and emphasis (lit,
  faded, plain: `emphasisOf`), one wire material per emphasis, one heat and one ghost. A material each made three
  refresh every material's uniforms for every mesh, each frame. The look sets each shared material's color once.
- **Picking reads the GPU** (`MeshPicker`): the side's meshes shown, whichever way they're drawn (solid, wireframe, or
  Diffs' heat and ghost twins: `drawnTwinsOf`, `shownToPicking`), are drawn into one float
  pixel through the camera narrowed to the point under the pointer (`pickWindowAt`, three's `setViewOffset`, which
  culls every mesh whose bounds miss it), writing where the surface is and which mesh it is (`pickedAt`), deformed as
  drawn, and in a second pixel of the same draw the face's direction there, from how the point changes across the
  pixel (`normalAt`; read back only when asked: the ring aiming a comment). The raycast takes the face's own, through
  the normal matrix. It picks the faces each slot's material draws (`facesOf`: a double-sided leaf card from behind too, and
  any part from behind in the Wireframe modes, whose lines show from both sides), not its alpha clip: a hole cut in a card picks the card. Three's `Raycaster` tested every triangle on the main thread: 90 ms a wheel notch, click or pan on 3 million
  triangles; read so, 2.5 ms. Its program is compiled as the renderer starts (`prepare`), or the first pick of each
  model waited 100 ms for it. A GPU without float pixels to draw into (`EXT_color_buffer_float`) raycasts.
- **A part lit up isn't outlined when it is dense** (`outlinesWhenLit`, past `LIT_OUTLINE_MAX_TRIANGLES`): its wires
  would only tint it, and three builds a wireframe's lines on the main thread the first time it draws one (140 ms and
  200 MB for 3 million triangles); its glow says it is picked. The Wireframe modes draw it whole.

- **Diffs** (Differences): the version after colored by how far each vertex is from the version before's surface,
  and the version before drawn as a ghost (`--status-deleted`) only where it is gone, over it in its depth. The
  measure (`compareSurfaces`, in the model worker, once per pair) takes each version's surface whole, so a mesh
  renamed or split still compares by shape, and measures each triangle exactly (`surfaceDistances`: closest point on
  a triangle, a bounding volume hierarchy; a uniform grid was tried and dropped, as a dense part beside an empty one
  put thousands of triangles in a cell). A vertex exactly at a vertex of the other version is 0 without a search,
  and each point is measured once (files repeat a corner per polygon): a 2M-triangle car takes 1.4 s unchanged, 5 s
  with every vertex moved. Each version's surface is made ready to measure against once (`MeasurableSurface`: its
  corners hashed, its triangles in the hierarchy) for all the other version's meshes, so a scene of 3,000 meshes
  compares in about 0.5 s; made once per mesh, it held the model worker, and every model read queued behind it, for
  minutes. What nothing is near saturates at a tenth of the model ("12 cm+" in the strip). The
  tolerance is a share of the model's size (`modelToleranceShare`, one setting for a bolt and a building), read out
  in mm, cm or m; `heatColors` keeps the clay within it and turns to the accent beyond, on the GPU: each mesh holds
  its vertices' distances once (`surfaceDistance`, `ModelRenderer.setHeat`), and the tolerance and colors are
  uniforms (`HeatScale`, `setHeatTolerance`), so the slider recolors at once without the main thread (coloring every
  vertex on it held it 160 ms a step on 3 million triangles). The regions and the "Moved" figure follow once the
  slider settles (`TOLERANCE_SETTLE_MS`), never at each step a drag passes. ‹ › step through the changed
  regions (`changedRegions`: changed vertices joined through their own triangles and shared corners, patches of
  either version within 3% of the model merged, as their boxes grow, in passes that compare only boxes overlapping
  along X (`NearRegions`; merging pair by pair and starting over took half a second for 3,000 patches); binning
  vertices into fixed cells was tried and dropped, as a coarse mesh read as 30 regions), each boxed just clear of its surface (`boxedRegion`) and glided to (`regionView`,
  `ViewGlide`): the camera aims at the region's centre, close enough for it to fill about half the view with some of
  the model around it (never closer than a few percent of the model, so a dent isn't a close-up of nothing), and turns
  to face it when it is turned away or seen edge-on from the camera's angle (more than 60° off): it looks from the
  side the region faces, the model's centre out through the region, from a little above (the first look's elevation),
  down onto a region on top at most 50°, and level at one facing down (from below, the camera went under the ground
  the model stands on); a region facing the camera already keeps the user's angle, so stepping stays calm. Framing
  every region from the angle the camera had, as F does, was tried first: two regions on either side of a model
  framed alike, and one turned away stayed out of sight. The strip adds "Moved 12% · up to 4.2 cm" (`movedStat`).
- **Diffs by look**: with the materials shown, Diffs compares how the versions look instead (`diffsCompares`):
  both drawn apart with their materials through the one camera and compared pixel by pixel on the GPU
  (`LookComparer`, the `lookDifferences` layout), as the image diff compares two images (`comparePixels`: the largest
  channel difference in sRGB, or the coverage's). What changed shows in the accent, shaded by the surface's own light
  so a surface changed whole still shows its form; the rest is a gray ghost of the version after. One rule covers a
  texture repainted under the same name (which `materialChanges` can't tell), a color, tiling, a normal map, a remap
  and a shape moved. It compares only once both versions' textures are loaded (`texturesSettled`, `shownLayoutMode`):
  sooner, a texture still loading on one side would light up; until then the version after shows alone ("Loading
  textures to compare…"). It sees what faces the camera, and a plain-colored part that moved onto itself looks the
  same where it overlaps: the shape's heatmap, with the materials off, tells those. It has no tolerance or regions to
  step through (they'd change with every turn of the camera), and no part lights up on a pick, as a part lit on one
  side would compare as a change; the version after's bones and the dots of nodes picked are drawn over the
  comparison, never into it. Its drawings are half floats (`target`): 8 bits of linear color would compare a dark
  tone's rounding as a change. Comparing what each texture's pixels hold, in UV space, was considered and
  dropped: it needs both versions to keep their UVs and mesh, and misses colors, tiling and remaps.
- **Split**: a half each, before on the left. **Swipe**: both through one full view, each cut at the divider
  (`SwipeDivider`, the image swipe's). **Onion**: each version drawn apart, cleared transparent, and blended
  (`Blender`): it tone maps what was drawn and lays it over the backdrop, so the onion looks as the other modes do and
  blends what is seen, not the meshes' depths; Play blinks (`BlendPill`, the image onion's). A version alone (added,
  deleted) takes the whole canvas. Modes are the image diff's, remembered apart (`modelMode`).
- **Framing**: both versions together (`framedBounds`), once both are read: framing one alone framed a pair whose other
  half was 100 times its size. Nothing frames until both are in the renderer either (`everyVersionHas`: each scene is
  built a render after its read; the camera gets the pair's bounds only then, so the first framing, F, a row picked
  and a resize share the rule): with one missing the renderer laid the other out alone, full width, and Split kept a
  framing made for twice its pane's width until the window was resized. The camera's rules are `ModelCameraControl`'s
  (`useModelCamera` wires it): until the user moves the camera or the app frames a part of the model (a row picked,
  F with something picked, a region stepped to), the model stays framed as the stage resizes and the panel docks;
  framing the whole model again (0, or F with nothing picked) makes it follow resizes again. The first framing and a
  resize place the camera at once; everything else the app frames (F, 0, a row picked, a region stepped to) glides
  there (`ViewGlide`, `VIEW_GLIDE_MS`: half a second, eased in and out, turning the short way round and zooming by
  ratio), as the Branch Explorer glides to what it reveals; under reduced motion it is placed at once. A jump left the
  user unsure what the view had done, above all when it turned. A framing first stops a drag's coast still under way
  (`useOrbitGestures` hands its `stopCoasting` to the camera): the coast's next frame took the camera back, and the
  glide never went. Anything that places the camera meanwhile (a drag, the wheel, the keys, a double-click) stops the
  glide where it is and carries on from there. Every move of the camera, whatever made it, goes through
  `ModelCameraControl`'s `moveCamera` and is told to `onCameraMove`.
  Framed so, a version far smaller than the other (a model exported 100× too big beside the fixed one) is a speck,
  and its pane in Split or Swipe would look empty: while it is under 12 px on screen and the other shows
  (`tooSmallToSee`, told every camera move through `onCameraMove`, glide frames included, and on each resize: the
  `onViewChange` of `useModelCamera`), its pane says so ("100× smaller: too small to see at this size",
  `TooSmallNote`) with "Frame it", which frames that version as a part (`framePart`: it glides there and stops
  following resizes). The shared framing stays: it is what lets sizes compare.
- **Controls**, as Unity's Scene view (`useOrbitGestures`); every move takes the model as far as the hand asked, at
  any zoom:
  - **Orbit and pan**: drag (or Alt+drag) orbits; right, middle or Shift+drag pans; a press that stays put is a click
    (`pressIsClick`). A pan moves what it grabbed exactly
    with the pointer: what was under it, else the model's centre (`workingDepth`); panning at the orbit target's depth
    crawled once the target was zoomed close in front of the model. Let go moving, either coasts a little
    (`ViewCoast`: the Branch Explorer's inertia, `SHORT_FLING` for a pan, the much softer `TURN_FLING` for a turn), and
    stops as soon as anything else places the camera. A trackpad's scroll already coasts by itself.
  - **Zoom**: scroll or pinch zooms at the point under the pointer; with nothing there, at the point under it as deep
    as the model's centre (`pointOnRay`: zooming towards the target alone slowed to a crawl as it neared it). A mouse
    wheel's notches glide, as in the Branch Explorer (`dollyGlide`, `isDiscreteWheel`): jumping at once by what the
    wheel said threw a model out of sight when spun fast. A trackpad and a pinch follow the fingers.
  - **Clicks and keys**: double-click orbits around the point clicked; a click picks the part under it and its match on
    the other side, and gives the pane the keyboard. F frames what is picked, or the whole model; 0 the whole model
    (`modelKeys`, in the shortcut registry).
  - **Moving through**: W, A, S, D (or the arrows), Q and E move through the model while held, as Unity's Scene view
    moves through a level (without holding its right button), the target going along: forward where the camera looks,
    at first half the model's depth a second (`workingDepth`: its centre's, or the target's from inside it), speeding up
    while held to five times that over a second and a half, four times as fast with Shift (`flyStep`, `flown`,
    `flyKeys`, `FlyKeysLoop`: every frame, never at the keyboard's repeat). ⌘, Ctrl or Alt joining in stops it, as
    macOS sends no key up for a key let go under ⌘. Only keys pressed on the pane itself move it: a control's arrows
    (the take's scrubber) stay the control's.
- **Draw modes** are Unity's (Shaded, Wireframe, Shaded wireframe), and material slots can show in their colors
  (`slotColor`: the avatar fills by name, so a renamed slot changes color) or their materials ("Materials" below).
- **Bones** (offered when a version has some, remembered): each version's skeleton over it, a line from each bone
  to its parent bone (`boneLinks`) and a dot per joint, where the bones are now.
- **Takes** (`ModelAnimationBar`, when a version has any): a take picked from both versions' (matched by name,
  `clipChoices`) plays on one timeline, each version its own take of that name at its own length, looping
  (`timeInTake`), so a shorter take ends sooner beside the longer one; a take only one version has says so. It starts at
  the rest pose, and going back to it or leaving puts every node back (`resetPose`). Bones are `Bone`s and skinned
  meshes `SkinnedMesh`es (their twins too, so they deform alike), named as the takes' tracks address them
  (`PropertyBinding.sanitizeNodeName`); the file's inverse bind matrices and bind matrix are carried into the viewer's
  space (`bindSkin`), or the root's units and axes would skin the mesh twice. The bind matrix is the loader's
  (`MeshSkin.bindMatrix`): an FBX binds a mesh where its node is, glTF in the file's space, ignoring the skinned mesh's
  node. Binding a glTF at its node instead drew a Sketchfab export (its meshes under a `Sketchfab_model` root that turns
  Z up and a node that scales centimetres) under them twice: a hundredth of its size, or torn into stray triangles.
  Blendshapes play too (a beating heart, a face): each mesh's are morph targets (`addBlendShapes`, at rest at 0, its
  twins sharing its weights), and a take's blendshape track, which names the mesh's node (a Group holding the mesh in
  the scene), is pointed at the mesh itself (`playableTake`), glTF's whole set of weights and FBX's one by its index.
  Before binding, `playableTake` leaves out every track whose node or property the scene hasn't (a node it doesn't have,
  blendshapes of a mesh without them), as three's `AnimationMixer` would log an error for each one it can't bind, so the
  tracks beside them still play; the bar then says so in one line (`unplayableWords`: "Blendshape animation isn't
  shown"). The rest pose puts the blendshapes back at 0 too (`resetPose`): a glTF's default weights (its mesh's or
  node's `weights`) aren't carried, so one whose rest shape isn't its base shows the base.
- **The scene**: clay lit by a soft studio (three's `RoomEnvironment`) and a key light over the camera's shoulder;
  each version's pivot axes, turned as the node every mesh hangs under and sized to the model (12% of it, not three's
  1 m, which stuck far out of a prop). A picked node with no geometry
  (a bone, an empty) shows as a dot on top of everything, framed with a third of the model around it. Colors come from
  `tokens.css` (`readModelPalette`, read again as the theme changes).
- **The floor**: both versions stand on one floor, the lowest point of the two (`shadowFrameOf`), so a model that
  rises or sinks between them shows it against the floor.
  - **A contact shadow** under each version, as Sketchfab grounds a model (`ContactShadow`): the model seen from under
    the floor through an orthographic camera, darker the nearer the floor (three's depth material, its depth as alpha:
    `shadowsByDepth`), the nearest surface winning by depth test and either side of it casting, blurred, on a plane
    under it. Three's contact-shadow example draws without a depth test, where the last surface drawn wins: a tabletop
    drawn after its legs hid their shadow. Only the solids cast it (camera layer `SHADOW_LAYER`, the one after the picker's
    `PICK_LAYER`), whatever the mode shows. It is drawn again only when the model, the bounds or a take's pose changes
    (`ModelRenderer.posed`, which the animation bar calls) or a lost WebGL context comes back, never as the camera
    moves. It covers the rest pose's footprint (the framed bounds): a take that walks the model off it, or below the
    floor, is cut at its edge. Diffs' version before (a ghost)
    and Diffs by look (a shadow would compare as a change) draw none. It is darker on the dark theme
    (`SHADOW_OPACITY`), whose backdrop shows less of it.
  - **An endless ground grid** on that floor, as Unity's Scene view and Blender draw theirs (`GroundGrid`): worked
    out per pixel over the whole view, where the camera's ray meets the floor; cells a power of ten that suits how far
    each part is (10 cm near, 1 m farther, 10 m towards the horizon), the smallest whose lines are
    `MIN_PIXELS_BETWEEN_LINES` apart fading into the next ten times larger; fading out at `FADE_DISTANCES` the camera's
    distance to its target; X and Z through the origin, muted (`AXIS_OPACITY`), say where the pivot is across the
    ground. A step lighter on the dark theme (its border colors sit too near its backdrop). Each pixel writes the
    depth the model's camera gives the floor there (`gl_FragDepth`), so the model hides the grid behind it.
  - Rejected: the grid as line geometry sized to the model. The near plane is as far out as the model allows
    (`clipPlanesOf`), for the depth precision Diffs hides the version before by, so it cut the ground between the
    camera and a model seen close; pulling the near plane in costs that precision, and a grid sized to the model
    ended in an edge or left the view empty. The grid at the pivot's height (y = 0) cut through a model whose pivot is
    at its middle while the shadow lay under it.
- **"What changed"** (`ModelChangesPanel`): folded by default to its title, its count and its risks, so the model has
  the stage, and remembered as the user leaves it (`modelChangesOpen`). Open, beside a pane at least `ROOMY_PANE` wide
  it is a column of its own; narrower, or folded, it floats at the stage's top right (under the onion's pill). A row
  picked frames and lights up its nodes on both sides; the rest fade. A row about a take's keys (or its item, folded)
  plays that take in the take bar instead (`takeOfPick`; the bar's take is the viewer's, `ModelAnimationBar`'s `take`),
  framing and fading nothing: a bone's dot marks where it rests, not where the take moves it. **The info strip**
  (`modelStats`): Tris, Verts, materials, bones, blendshapes, animations and size, "before → after" where they changed,
  both sizes in one unit.

### Comments on the model

A place may pin comments on the model and take what a click marks on it without the model diff knowing what they are
(`ModelAnnotationsContext`, as `ImageAnnotationsContext` does for an image; a review's comments,
docs/features/code-reviews.md "Comments on 3D models"). A `.meta` shown as its model takes none (`ModelMetaDiff`): its
comment would sit on the `.meta`'s revision with a point in the model's space, which no other client could place.

- **Pins** (`ModelPin`): a spot (`ModelSpot`: a point in the file's own space, and the part it's on with the point in
  that part's space) on a version, drawn by `ModelCommentsOverlay` over the canvas in the bubble every pin shares
  (`PinBubble`). Each is placed on its part as that version draws it now (`pinPlacesOf`, `placedSpot`: the part found
  by its names as the file writes them, `nodeNamesOf`, which a glTF's loader renames apart, `ModelNode.fileName`;
  same-named siblings told apart by the point, `nodeOfSpot`), so it follows the part to where another
  version has it, and while a take plays. A point on a mesh a take reshapes (skinned, which its bones bend, or with
  blendshapes, which it morphs) follows the surface, since the mesh's node stays where it is: the pin is anchored on the
  mesh's triangle nearest its point at rest, by where in the triangle the point is (`skinAnchorOfSpot`, from `local`,
  so comments written before follow too), and each frame is that mix of the triangle's three corners as drawn now
  (`drawnAnchorPoint`, three's `getVertexPosition`): three vertices a pin, whatever the mesh's size. A triangle rather
  than the nearest vertex: on a low-poly part the nearest corner can be far from the point, and an offset kept from it
  turns wrong as the bones turn it. Rest meshes are kept per node and model (`restMeshesOn`), anchors per spot
  (`skinAnchorOfSpot`): a part is placed at rest once for all its pins, and a comment dragged while it's written is the
  only one anchored again. A part another version hasn't leaves the pin at its point (`partGone`). Where the point shows is projected as the version's pane
  draws it (`ModelRenderer.screenProjectorOf`, `projectorOf`) after every frame drawn (`onFrameDrawn`): a turn, a
  glide, a take, a resize move the bubbles without React rendering for each frame. Off its pane or behind the camera, a
  bubble hides; each version's pins sit in a layer cut to where it shows (`ModelRenderer.paneRectOf`, `paneOnCanvas`:
  its pane, or its side of Swipe's divider), so none is drawn over the other version. Once the view is still (`SETTLE_MS`), a pin whose point something else is drawn in front of, picked under its
  tip (`hiddenBehind`), eases to faded and smaller, still there to click, and back once it's in view. The opened pin's
  card sits beside it (`pinCardPlacement`), following it as the view moves, narrowed on a stage narrower than it; while
  only a take moves the pin it holds still, so it doesn't wobble, until the pin would go under it or stray past `CARD_LEASH`
  (`keptCardPlacement`). Off its pane it hides with its pin, the focus it held going to the stage (`setCardHidden`); the wheel over a card scrolls the card, never zooms (`isOnStageControl`).
- **Marking a spot**: where the place takes comments (`takesModelComments`: the version it comments on shows), the
  stage's first control and **C** (`modelComment`) turn the pointer into the comment cursor; a click marks the point
  under it on that version (`ModelRenderer.pick` with `only`, `paneOfSideAt`: whichever version a swipe or the onion
  shows there), a click on nothing marks nothing, and a drag still turns the model. A click marks a point; with Shift
  held, the whole part (`stageClickOf`; a Shift press that stays put is a click, a Shift-drag still pans:
  `pressIsClick`), as the comment button's tooltip, the shortcut's label and the hover's hint say. Shift, not Alt: many
  Linux desktops take an Alt-click or Alt-drag to move the window. Meanwhile the pointer shows what a click marks on that
  version: a ring lying on the surface at the point, the same size on screen at any distance and lifted a hair off it
  (`setCommentAim`, `showCommentAim`, `aimRingPlacement`, `aimShownWhileCommenting`), and "Point on Wheel" beside the
  cursor (the part's name as the comment's card will give it); or, with Shift held, the whole part lit up as a
  comment's part is and "Whole Wheel" (in Diffs only the words: its colors say what changed, and by look a part lit
  would compare as a change); pressing or letting go of Shift changes it at once, the pointer still
  (`hoveredPartOf`, `hoverLabelOf`, `CommentHoverLabel`). The comment cursor is drawn up and to the right of its hot
  spot, its tip on the ring's edge, so it covers nothing it marks (`--cursor-aim-comment`); with Shift, with no ring,
  it marks the hot spot with a dot of its own, in the same place, so it never jumps (`--cursor-aim-part`).
  A part is never lit while a click would mark a point, so the light never promises the whole part. Nothing shows over empty space, a pin, a card or
  a button, nor while a button is held (`hoverPicks`: a drag turns the model). It shows in every mode: in Diffs by look
  the ring is drawn after the versions are compared, so it never shows as a change (`aimRingPass`). It goes once
  commenting stops or the pointer leaves the stage. It lights as soon as commenting starts with the pointer
  over the model, and follows what moves under a still pointer (a turn's coast, a glide, flying, a take): each frame
  drawn asks again. Picking reads the GPU, so it runs at most once a frame, and only when the pointer moved a pixel or
  the model moved under it (`pickAgain`, `ModelRenderer.moves`: the camera, a pose, the layout, the size, the models;
  a part lit up redraws without moving anything) (`useCommentHover`); what's lit is the part hovered with Shift held,
  nothing while a point is aimed at, else a comment's (`litWhileCommenting`). What it writes is
  `spotOfPick`/`spotOfHit`: the point where the part rests (a take playing moves the part, not where on it the comment
  is; on a skinned mesh or one with blendshapes it reshapes the surface, so the hit is carried to rest by the same place on
  the same triangle, `restPointOfHit`), the part's names and the point in its space, and the camera. A comment being written drags by its bubble along
  the surface, picked again under the pointer. **Esc** (`modelCommentLeave`) stops, or closes the card open, wherever the keyboard is in the diff, as on an image (docs/features/code-reviews.md). Keys typed
  in a card (F, 0, C) stay the card's (`keyTakenByText`).
- **A part lit up**: a comment on a whole part lights its part (the view's own emphasis, the rest faded) while its
  bubble is pointed at or focused, its card open, or it's being written (`litCommentPart`); never while Diffs by look
  compares, where a part lit would compare as a change.
- **Going to a pin** glides the camera (`ModelCameraControl.frameView`) to the view its author had, carried onto the
  part as it is now, or, when the comment doesn't say, facing the point from the side its surface faces, as stepping to
  a changed region does (`viewOfSpot`, `regionView`): the point in the middle, so its bubble shows.

## Beside the model: its `.bin` and its `.meta`

A version is read with what it needs beside it (`useModelReadOptions`), found by a `SiblingFinder`
(`SiblingFinderContext`): a workspace file's sibling is the file beside it, on disk or as loaded (`workspaceSibling`);
a committed diff's (`diffSibling`, provided by `DiffBrowser`) is the entry of the same diff (a glTF's shape lives in
its `.bin`, so a changed shape changed the `.bin` too, with its own revisions; a moved model's `.meta` moved with it, at
its old path on the side before), or, when the diff left it alone, the file where the diff points to (`cs:N`, the
branch's head, `sh:N`, a label's: the same on both sides). Beside a model under an xlink (its repository isn't the workspace's),
that file is read through the tree there, one `cm ls --tree` and its `cm cat`, never a `serverpath:` that can't reach
it (ARCHITECTURE.md "Xlinks"); in a shelve or at a label, whose trees `cm ls` can't list, it isn't found, and the viewer
says what the model needs. A last change in Files or Browse repository (`lastChangeSibling`,
provided by `RevisionChanges`) finds it in the tree's own listings, no `cm` command added: changed in the same
changeset or shelve as the model, its revision and the one before; untouched by it, its one revision on both sides;
changed since, in another repository, or not listed (private, in a folder not opened), none. A history's revisions
(`historySibling`, provided by `RevisionComparison`) find it as it was in the changeset that made each revision, read
from that point's listing ("Read from the folder's listing" below), at the point their materials use too
(`historyPointOf`, `revisionsAssetsPoint`); none under an xlink (a changeset of the xlinked repository, whose paths
aren't the workspace's). A history names its files at the path it was opened at (today's, or the path at a revision
when opened from Browse repository or a diff's entry), which in another revision's changeset may have held another
item, or none: the model moved or renamed since, or before, its folder renamed, on another branch. So the sibling
carries the revision it goes with (`beside`), and main reads it only where the folder's listing has that very revision
at that path (`listedRevisionOf`), from the listing that finds the sibling: no command added when they share a folder,
one `cm ls` of the model's folder when the sibling is below it. Elsewhere it reads as absent, and the model says what
it needs, as before. Guessing from the moves `cm history --moveddeleted` lists was tried and dropped: it lists moves
by changeset number across branches, not a parent folder's rename, and doesn't know which path the history was
opened at. A model beside a `.meta` read so (`readBeside`) reads as empty where the `.meta` wasn't there: an answer, as an
absent sibling is ("A model's `.meta` diffed alone" below).
Each side is its own point, so a sibling unchanged between them is read once per side, one `cm cat` more per
comparison (the model too, for a `.meta`'s History). Sharing one read needs each sibling resolved to its revision
before its bytes are asked, a step in every reader of siblings. Keeping `cm cat revid:` bytes in main by revision, as
`listedRevisionOf` already resolves one, was rejected too: it would hold whole `.bin` files and models, up to
`MAX_MODEL_BYTES` each, in main's memory for a read the renderer's cache already keeps. A merge's revisions find
none. A sibling is found beside the path each side was read from (`sourcePathOf`), never the diff's
file name, which names the next file while the one before still shows. Its name never reaches above the model's
folder, and main refuses a workspace file outside the workspace anyway (`workspaceFileOf`): the renderer is not
trusted.

- **Read from the folder's listing**: at a changeset or a branch's head, `api.content.readBytes` reads a sibling
  (`repositoryPath`) by its revision there, as the listing of its folder names it (`RepositoryTrees.fileAt`,
  `fileBeside`: the folder's children alone, `cm ls --tree` without `-R`, in a pooled `cm shell`, kept per point; or a
  listing with everything below it the Materials look already asked; then one `cm cat revid:`), through xlinks too.
  Never a whole subtree for one file: a model in `Assets` itself would list the project. The `cm cat` is skipped where
  the workspace's file there has the listed revision's size and hash (ARCHITECTURE.md "Server budget", "Revisions on
  disk"), as for every sibling and texture, in any diff. A sibling the tree hasn't, as a model without a `.meta`, costs no command at all: a
  `serverpath:` then the tree asked in turn left two failing commands in the log for each.
- **Absent is an answer**: `api.content.readBytes` reads a file that isn't there as null (the disk's `ENOENT`, `cm`'s
  "The item … does not exist": `isMissingItemError`; `cm ls --tree`'s "Can't resolve the selector for the item":
  `isNotInTreeError`; a folder listing without it), cached as any content, so a model without a `.meta` costs its
  reads once. Any other
  failure rejects, shows Unity's defaults meanwhile and is read again, never kept as "no `.meta`": the server, and a
  changeset, branch or shelve that is gone (`cm` says "does not exist" of those too, which tells nothing of the file).
  In a shelve or at a label, which have no tree to list, a sibling is read by `serverpath:`, whose "The specified
  revision was not found" is the answer there (`isMissingWhereNoTreeIsListed`). It checks a file's size
  before reading it.
- **Read once**: a pending file is read anew on every focus, as new arrays; while its bytes are the same (`sameBytes`),
  the viewer keeps the model it has (`useStableModel`), its read, scene and comparison. Typing into a model written as
  text (or its `.meta`) renders it once typing pauses (`useTypingPause`), not at every keystroke.

- **A glTF's companions** (`gltfCompanions`, from its JSON, decoded as glTF writes URIs) are read as bytes
  (`api.content.readBytes`: an opaque binary has none in `FileContent`), and handed to the loader as `blob:` URLs
  (`noTextureLoading`'s companions); one it can't find still says it needs it (`gltfNeed`). Reads are keyed by the
  model's bytes and the options they were read with (`readModel`).
- **Import settings**: the `.meta` beside the model (`readImportSettings`, over `parseUnityYaml`, the YAML subset Unity
  writes; Unity's defaults without one, or for glTFast's importer): the Scale Factor and Convert Units, scaling the
  model as Unity does (`importScaleOf`, applied in the worker once the file's own units are known:
  `ParsedModel.importScale`, apart from `unitScale`, so a resize names its cause), the Humanoid avatar's bone map,
  the clips cut from the takes by frames (counted at the FBX's frame rate, `TimeMode`; 30 fps without one), and the
  materials remapped onto slots. `importSettingsChanges` tells what the settings do with the model that no longer
  fits it, only when this change broke it: a remap onto a slot it doesn't have, an avatar bone it doesn't have, a clip
  past its take's end or from a take it doesn't have; and a Scale Factor changed. Nothing of them is told when a
  side's `.meta` read failed (`whatChanged`'s `settingsRead`): Unity's defaults stand in for it, and aren't its
  settings. One `cm cat` a side, cached.
- **A model's `.meta` diffed alone** (`modelOfMeta`) shows as the model under each version's settings (`ModelMetaDiff`,
  "Code | Model", the model by default, remembered as `representations.meta`): raising the Scale Factor instead of
  exporting again reads "100× larger in Unity". Only where the model can be found beside it (`modelBesideMeta`): in
  History too, beside each revision at its point (`historySibling`); elsewhere the `.meta` is its text. Once read
  (`metaModelView`), a side whose model wasn't beside it then (in History, a `.meta` moved since or before) shows
  empty, and where neither side has it the `.meta` is its text, as any text file (`onModelAbsent`: its change arrows,
  notices and "No content changes", without "Code | Model", as there is no model to show); only a model that couldn't
  be read (the server) says "Couldn't read". A model that didn't change is read once for both sides
  (`modelReadsOfSides`), except in History, where each side is its own point and the model is read at each.

## Materials

The **Materials** look (off by default) shows each material slot with its color and textures as Unity would show them.
With slot colors it is one choice (`SurfaceLook`: clay, slot colors, materials; `clickedSurface`): turning one button on
turns the other off, the one on clicked again goes back to clay, and the choice is remembered across files and sessions
(`modelSurface` in `diffPreferencesStore`, which migrated the old `modelColorBySlot`). The button ("Show materials and
textures") shows only when some
slot would show more than clay (`materialsOffered`: a remap, a texture, a color or transparency of its own). In Diffs
it compares how the versions look ("Compare materials and textures", `materialsButtonLabel`; Diffs by look under "The
view"); slot colors stay there, off, saying why (`surfaceButtonDisabledReason`: their colors would hide the
heatmap's), and come back in the other modes. The merge cards' stills stay clay (`modelThumbnail`), on the same floor, shadow and grid as the live view.

- **Where the version is, never another revision's files.** Each version's materials and textures are the ones that
  go with it, looked up at its point (`AssetsPoint`, found by `AssetsPointContext`, `assetsPoints.ts`): a workspace
  file's (pending changes, a workspace file anywhere) on the disk as it is now; a committed diff's (`diffAssetsPoint`)
  in the repository's tree where the diff points to (`cs:N`, the branch's head), the side before as that tree with the
  diff's own changes undone (`changedAssetsOf`: each file as it was, one the diff added gone, a move both ways; past
  `MAX_CHANGED_ASSETS` the side before has none; a request carries only those under the model's Unity project, or its
  folder outside one, `pointForModel`, as main's search goes no further); a history's revision at the changeset that made it
  (`revisionsAssetsPoint`), whatever its path was then: materials resolve by GUID and texture name, not by the
  model's path; Files' last change at its changeset, and before it, that changeset's own changes as their
  parent revisions (`lastChangeAssetsPoint`, `AssetsBefore` `changeset`). Anything else has no point (a merge's
  versions, a shelve's or a label's tree, which `cm ls` can't list, a revision of an xlinked repository in History or
  Files, whose tree's paths aren't the workspace's, and any revision there while the workspace's repository isn't
  known yet, `inPlaceRepository`, which compares specs as `cm` names them: ARCHITECTURE.md "Unity organizations"): only what its file holds shows (a glTF's own images), never the
  disk's files, which may be another revision's. The disk's look was rejected for that reason: a model on a branch
  the workspace never loaded showed clay, and one at another revision showed the workspace's textures, wrong. Only the
  model's own `.meta` is read as the version's sibling (its remaps, with its import settings), and an OBJ's `.mtl`
  (`MaterialVersion.sibling`). In a committed diff, in Files and in History each side keeps its own; where none was found for the
  version (`settingsFrom: 'none'`: a last change whose `.meta` changed since; in History, a revision under an xlink or
  one the model wasn't at its path in; a merge's, which finds no sibling) the workspace's (`takesWorkspaceSettings`, `useWorkspaceImportSettings`), as Unity imports it now:
  an FBX whose materials Unity doesn't make shows clay, never the file's own. A `.meta` whose read failed (`'failed'`)
  shows the defaults until it is read again, never the workspace's look meanwhile; a side waiting for the workspace's
  `.meta` looks nothing up until it is read (`materialsInputOf` is undefined). Without a workspace the look isn't
  offered. A model under an xlink is where the workspace has it, though its revision is the xlinked repository's: a
  diff names it by its workspace path, the xlink's folder included (`modelWorkspacePath`), and the tree's listing walks
  through the xlink, naming each file's revision in its own repository.
- **At a point of the repository** (`RepositoryAssetTree`, one per workspace and point, kept by `RepositoryTrees`):
  the same Unity search as on the disk, over what `cm ls <folder> --tree=<point> -R --format=…` lists there
  (`treeListingArgs`: path, type, size, revision, hash, repository, changeset, parent revision). The listings are the
  point's, whichever side asks: both sides of a diff share them, each seeing them through its own view with its change
  undone (`view`'s `before`; keying the tree by the side too listed the same folder twice). The model's folder is listed
  first (most lookups end there: a glTF's images, a `Textures` folder of its own); the project's root only when a
  lookup reaches past it, once; a model right in the project's root or `Assets` lists the project once for both. Both
  run in a process of their own (`execute`): a subtree may be a whole project, which must never hold a pooled shell
  other reads wait for. Outside a Unity project, only the model's folder is listed. A changeset's tree is kept for
  good, a branch head's for `BRANCH_TREE_LIFE_MS` (shared with the renderer's queries: people check in), the latest
  eight points; reads at once share one listing, one that failed (the server) fails the find, never reads as "not
  there" (`TreeListingError`), and is asked again by the next read, a project index's included (a GUID's search
  answers `unread` meanwhile, and the renderer never keeps such an answer: `findStaleTime`). Names
  compare as the disk does (case aside on macOS and Windows). The project itself, its packages (`Packages/manifest.json`)
  and its `Library/PackageCache` are read on the disk: they are how this machine's Unity imports the project. A
  GUID's search reads each `.meta` head by its revision, a folder's `.meta` files together (their downloads one batch,
  where the index asks 16 at a time), at most `MAX_META_DOWNLOADS` downloaded per page at a point (a page's go as it closes, and the next page reads them again; a point keeps the indexes of its latest `KEPT_INDEXES` pages and sides); past it the GUID isn't known
  missing (`unread`). The side before a changeset (Files' last change) undoes only the files of its own repository
  (changeset numbers are per repository, an xlinked one's may match); a file it deleted isn't in the tree after it, and
  isn't found.
- **Reading a file found** (`api.unityAssets.read`, `RevisionDownloads`): a disk file from the disk; a repository's
  revision from the disk when the workspace's file at that path has its content (`WorkspaceCopies.read`: same size and
  MD5 as the listing's hash, read into one buffer of its size; a file known to differ isn't read again until it
  changes, a match is always hashed again on the bytes returned), else downloaded. The textures are read a few at a
  time (below, "Budget"), so the look first asks for every repository revision it will read (`api.unityAssets.download`,
  `RevisionDownloads.fetch`: the disk checked without keeping its bytes, `WorkspaceCopies.has`, from the hash known for
  the file as it is when there is one); their reads then find them downloaded, never starting a `cm cat` of their own:
  it asks for at most `MAX_DOWNLOADED_AHEAD_BYTES` (512 MB, half the downloads kept; a revision of unknown size, the
  side before's, counts as `UNKNOWN_TEXTURE_BYTES`, 64 MB: `downloadedAheadBytesOf`) at a time, the next part as the
  first texture in it comes up, so what one look fetched is still kept when read. The 1 GB kept is one budget for every
  window: past it (two looks downloading at once), a texture let go of before its read is downloaded again, alone; and a revision whose batch failed fails
  its read at once, until it is fetched again (64 textures with the server down would otherwise start 22 more
  commands). Keeping fetched revisions past `MAX_KEPT_BYTES` until read was tried and dropped: it needed a budget of its
  own, a cap, a time-out and to tell which read took each, for what asking a part at a time does. The reads asked at once (the look's downloads, a ring of `.meta` files) wait until each has checked the disk, then go in one `cm cat <spec>;<file>
  <spec>;<file> …` (`catBatchesOf`, `catArgs`, the batching `RevisionCat` shares), which downloads them in one
  batch, in a process of its own; a batch holds one
  repository's revisions (an xlinked one's apart: `cm cat` resolves each repository's on its own) and stops at
  `MAX_BATCH_BYTES` (64 MB by the sizes listed, so the first textures show sooner) and at a command line Windows can
  start; a folder whose path holds `;` takes each as `--file=`. A revision listed past `MAX_MODEL_BYTES` is refused
  unread. `cm cat` writes every revision it has even when one fails, so each read is told apart; after a failure a file
  is kept only when its size and hash are the listed ones (one cut short by a dropped connection would serve a broken
  texture for the session), and those that can't be told (the side before, size and hash unknown) are downloaded
  again once, together, in one more batch (never one process each: a failed batch of 64 would start 64). A revision is downloaded once however many ask, each download to a file of its own (one let go and its
  download again never meet). What a model's diff downloads (its textures, its materials, the `.meta` files its
  GUIDs were found through) is kept while the page showing the model is open, and deleted as the page or its window
  closes, unless another page still open holds it (find-in-files.md "What's kept, and for how long"); opened again,
  the page downloads them again. Every read and fetch names its page (`api.unityAssets.find`, `read` and `download`
  take its `scope`; `RepositoryTreeSource.read` its holder), and a repository's tree keeps an index per page, its
  listings shared. A model in Changes keeps them while the window shows the workspace; one in a view's details panel, while
  the window is open. The latest
  `MAX_KEPT_BYTES` (1 GB) are kept at most, in `uvcs-revisions-<pid>-…` under the OS's temp folder, a file let go read again if a read still wanted it, the folder
  made again before each batch (macOS and systemd-tmpfiles clean temp folders idle for days). It is deleted as the app
  quits (`dispose`, on `will-quit`; a file Windows still holds leaves it, never failing the quit), and those a crashed
  or killed session left (their process gone; never another app's running beside it, as a development build beside
  the installed one; a pid Windows reused keeps one until that process ends) as the next one starts
  (`removeLeftOvers`), before it makes its own. The renderer keys
  each read by the file's version (`foundFileKey`), and a texture need by it too: both versions of a model may find a
  texture at one path in two revisions, each shows its own. Reading the textures by `cm cat` one by one, as the
  sibling reads do, was rejected: a batch costs one round trip.
- **Progress, said in the info strip**: the Textures figure with a small ring (`ModelStat.progress`, the design
  system's `ProgressRing`), spinning from the moment the look is on while the versions' materials and textures are
  being found (`TexturesReport.finding`: a listing, `.meta` and `.mat` reads), then filling as "Textures 1 of 2" counts
  up while they download and decode, its tooltip saying how many come from the repository ("Getting 2 from the
  repository…") and how many decode; gone once done. Nothing over the model: a slot whose base map is on its way is
  drawn in its color darkened to a mid tone (`WAITING_SHADE`, `slotLooks`), so a model whose materials are white under
  their textures (most glTF exports) reads as not yet textured rather than flashing bright clay; its own color where
  the texture fails. Before the materials are found, each slot is already drawn so, from its source alone (`findingLooks`: a
  file's material in its color, darkened where it has a base map; a project's material darkened), so turning the look
  on, or selecting another model with it on, goes from that straight to the textures, never through clay first.
- **Where each slot's material comes from** (`slotSources`, as Unity's ModelImporter decides for FBX and OBJ): with
  Material Creation Mode None (`materialImportMode: 0`, or `importMaterials: 0` in a `.meta` older than Unity 2019.3)
  clay, unless `remapMaterialsIfMaterialImportModeIsNone: 1` (absent, as before 2021.2: clay, as Unity imports it); a
  slot the `.meta` remaps (`externalObjects`, by slot name) takes that `.mat`, and one remapped to a GUID the project
  hasn't is clay (Unity assigns the missing asset, never the file's own), and one remapped to Unity's own
  (Default-Material, by the built-in GUIDs `0000000000000000f000000000000000` and `…e000…`, `isBuiltInGuid`) is Unity's
  default look, looked up nowhere; any other slot the file's material, an OBJ's from its `.mtl` (`readMtlMaterials`,
  read beside it as the version's sibling). The legacy external location (`materialLocation: 0`, obsolete since 2019.3) counts as the
  file's own; its `Materials/` folder search isn't done. A glTF's materials are glTFast's: the file's, keyed by
  material, not name (`slotKeysOf`: Sponza's 25 are all unnamed); a map on the second UV set (`texCoord: 1`,
  `TextureUse.channel`) samples it (`uv1`), GLTFLoader's copy of its texture known by the image source it shares; a
  specular-glossiness material (`KHR_materials_pbrSpecularGlossiness`, which three no longer reads) takes its diffuse
  texture and factor as glTFast does (`withSpecularGlossiness`).
- **A `.mat`** (`readUnityMaterial`, over `parseUnityYaml`, which joins values Unity folded onto the next lines): the
  base map is the first set of `_BaseMap` (URP), `_BaseColorMap` (HDRP), `_MainTex` (Built-in), else a Shader Graph
  texture whose name says it is the base color (`_MainTexture`; never one named normal, mask, detail…; a name that says
  nothing, `Texture2D_B222E8F`, is none); the normal map `_BumpMap` or `_NormalMap`; tiling and offset; the color
  `_BaseColor` or `_Color` (sRGB); alpha clip (`_AlphaClip`, `_AlphaCutoffEnable`, Built-in `_Mode` 1, cutoff
  `_Cutoff`/`_AlphaCutoff`), transparency (`_Surface`, `_SurfaceType`, `_Mode` 2 or 3; a `_Mode` left over is ignored
  where `_Surface` or `_SurfaceType` is set), both sides (`_Cull` or `_CullMode` 0, `_DoubleSidedEnable`). Textures by
  GUID; one of Unity's own is there, never missing, and not drawn.
- **Unity's texture search** (`textureCandidates`, `main/unity/textureSearch.ts`), for a texture the file names: a
  `.meta` remap of the texture by its name without extension (by GUID); the model's folder; `Textures/` there and in
  each folder above it up to `Assets` (the project, `unityProjectFound`: the nearest folder above the model whose
  `Assets`, which the model is under, has `ProjectSettings` beside it, as a project may sit in another's `Assets`;
  without one, the outermost folder holding an `Assets` named exactly so, as a vendor's package keeps its own inside the
  project's, else of any case, `unityProjectOf`; outside one, up to the workspace's root); the stored relative path (FBX
  `RelativeFilename`, `..` resolved, kept only inside the project); the stored absolute path, only when it is inside the
  project on this machine (another OS's path is nothing here); then, with "search textures globally", any file of that
  name in `Assets`, nearest first (`preferredMatches`). That setting (`searchTexturesGlobally` under `materials:`) is
  read as written; without it, as the importer that wrote the `.meta` did: below ModelImporter `serializedVersion` 24600
  it always searched, from it it doesn't. Names compare as the disk does (case-insensitive on macOS and Windows);
  nothing outside the workspace is read (`workspaceFileOf`). A glTF's images by URI are files beside it (`siblingPath`),
  where the version is.
- **The project's index** (`ProjectAssetIndex`): GUIDs from each `.meta`'s second line, and file names, read outward
  from the model (its folder's subtree, then each folder above it, then `Assets` and the project's `Packages`), a lookup
  stopping at the first ring that answers; what Unity skips (`.hidden`, `Name~`) is left out. A GUID none of them has is
  looked for last in `Library/PackageCache`, where Unity keeps the registry packages it resolved (a URP material a model
  is remapped to), with the same head-only `.meta` reads: only on such a miss, as the cache holds thousands of package
  files, and never the rest of `Library`. A package loaded from a folder outside the project
  (`file:../../Shared/com.studio.art` in `Packages/manifest.json`, `loadsPackagesFromOutside`), which Unity reads where
  it lies, isn't read: in such a project a GUID found nowhere isn't known missing (`outsidePackage`). Without a package
  in `Library/PackageCache` (no `Library`: a project never opened in Unity on this machine; or packages not yet resolved
  there) a GUID missing elsewhere isn't known missing (`pathOfGuid` answers `GuidNotKnown`, `noLibrary`): no risk is
  told, and the look shows clay, as for any material not found. The watcher doesn't see `Library` (`ignore.conf` hides
  it), so the package cache is read again once `Packages` itself changes (Unity rewrites `manifest.json` or
  `packages-lock.json` as it changes the packages it caches); a change anywhere, which drops the rest of the index,
  keeps it, as it says nothing of the cache. As Unity also changes the cache unseen (an upgrade replaces `@17.0.3` with
  `@17.0.4`; the `Library` deleted), a hit there whose `.meta` no longer says so drops the whole cache, and each miss
  over a cache read whole lists its top again (one directory read per miss) and reads it again where its packages differ
  (`packageCacheUnchanged`). The watcher keeps the rest current (`WorkspaceWatchers.listen`: a changed folder is read
  again when next needed, a change anywhere drops it, and so does the watch breaking or stopping; the app's own `cm`
  writes, whose events the watcher drops, count as a change anywhere once they settle, and again when their grace ends,
  `AFTER_OWN_WRITE_GRACE_MS`, as the watcher drops what changed meanwhile as theirs). It is kept only while the watcher
  sees the whole workspace (`coverageOf` is `full`); otherwise a find that starts while no other is under way reads the
  project's folders afresh (finds at once, both versions of a diff, share that read: one starting would overtake the
  other's), and keeps only the package cache (which no watcher sees anyway, and which checks itself:
  `packageCacheUnchanged`). A GUID found is checked against its `.meta` once more. A folder is read once however many
  finds ask at once; once all is read, a miss misses at once. A read that a change overtook keeps nothing, and a find
  after the change never joins it: the listing or GUIDs of a folder forgotten (or of everything cleared) while being
  read are dropped when they arrive, and a whole read the project changed under isn't whole. Only what isn't there is an
  answer: a read the disk refused (a `.meta` Unity or an antivirus holds, too many files open) is kept as nothing and
  read again, and at most 32 files are open at once (`diskProjectFiles`); a GUID is told missing (`pathOfGuid` null)
  only after whole reads no change overtook, of the project and its package cache: when in doubt it says why it can't
  tell (`GuidNotKnown`, with each lookup: finds at once each get their own), as a material told missing that isn't is
  worse than one not told. On macOS folders compare in one Unicode form (the watcher names them decomposed, listings may
  be composed). Changes inside folders `ignore.conf` hides from the watcher aren't seen: an `Assets` folder is versioned
  content. Measured by hand on a project of 100,000 assets (1,000 folders): a GUID it lacks reads it all in about 2.1 s,
  once; the next lookup reads nothing. Tests count the reads (`ProjectAssetIndex.test.ts`).
- **Formats** (`imageFormatOf`), decoded in the image decoding worker (`imageDecoding.worker`, which the image diff
  shares: diff.md "Unity's texture formats", what that costs), never on the UI thread (where it can't start, textures
  don't show): PNG, JPEG, GIF, BMP, WebP by the browser (`createImageBitmap`); TGA, TIFF (LZW
  too), EXR (DWAA too) and Radiance HDR by three's loaders (high dynamic range clamped and encoded as sRGB); PSD and PSB
  by the app's own reader of the composite image (`readPsd`: raw or RLE, 8 or 16 bits, RGB or grayscale, alpha; read by
  content, so a PSD named `.psb` reads). Unity imports a `.psb` (a PSD named so too) only in a project with the 2D PSD
  Importer package in `Packages/manifest.json` or `packages-lock.json` (`listsPsdImporter`, `importsPsb`); elsewhere it
  says "this project doesn't import PSB files" and the slot keeps its color. A PSD saved without "Maximize
  Compatibility" (Version Info's `hasRealMergedData`), or in CMYK, Lab, indexed or 32 bits, says so. DDS, KTX and the
  rest aren't shown. A library for PSD (ag-psd) was set aside: layers, effects and text a texture never needs, more of
  an untrusted file parsed; the one thing it would add is flattening the layers of a PSD whose composite is blank.
  The decoders, the header sizes, the limits before decoding (`sizeProblem`) and the words for what doesn't decode
  (`imageProblemWords`) are pure helpers in `lib/images`, which the image diff decodes these formats with too, in the
  same `imageDecoding.worker` (a `paint` request)
  (diff.md "Unity's texture formats"); what only the look needs (the budget, flipping, the bitmaps) stays here.
- **Budget** (`textureBudget`): at most 64 texture files a model (`MAX_TEXTURE_FILES`, both versions together, each file
  once); each drawn at most 2048 px on its longest side, 1024 past 24 textures, with mipmaps; refused before decoding
  past 16384 px a side or 8192² pixels (`imageSizeOf` reads each format's header first), and unread past the read's own
  size cap (100 MB, `MAX_MODEL_BYTES`). Three textures are read and decoded at a time (`TEXTURES_IN_HAND`: one read
  while the worker has two in hand, shared with the image diff's paints), each holding its file's bytes only until the
  worker has them: reading forty 4K PNGs (1.2 GB) at once took the renderer to 2.8 GB and the main process to 1.4 GB; three at a time, 1.5 GB and 0.4 GB, as
  fast. A file version decodes once (`textureLoads`: by its version, `foundFileKey`), and its bitmap is kept
  (`DecodeCache`) while a viewer shows it (`holdTextures`), past any budget, and besides those the latest 192 MB, for
  the next model (a load still waiting its turn that the cache let go of meanwhile reads nothing); a bitmap let go of is closed at once (its pixels freed then, not when collected), and every one 30 s
  after the last viewer goes. One GPU texture per bitmap and use (`LookTextures`), freed when no look uses it, or with
  the renderer.
- **Drawn** (`SlotLookMaterials`): MeshStandardMaterial, no metal, roughness 0.6, under the same studio; base maps sRGB,
  normal maps linear (a texture's own `.meta` isn't read); an FBX's or OBJ's textured material untinted (Unity's
  ModelImporter drops the diffuse tint), a glTF's tinted by its base color; alpha clip as `alphaTest`, transparency
  blended without depth writes, both sides per material. A blended material with nothing see-through (its color whole,
  its base map without a transparent pixel, `TextureDecoded.opaque`, or not decoded yet) is drawn opaque (`drawnAlpha`):
  Sketchfab exports skin and cloth as blended over textures with no alpha, and blended, a character's triangles drew
  in no order, the inside of its mouth through its lips; textures the right way up from the decoder (FBX, OBJ and Unity
  UVs start at the image's bottom). The model shows in its materials' colors (darkened where a texture is on its way,
  "Progress" above) at once and textures appear as they decode: nothing over the model, no reframing. A picked part lights up and the rest fade, as with clay. Turned off, the look's
  materials and textures stay until the file changes, so turning it on again is immediate.
- **What doesn't show, said once** (`texturesStat`): the info strip's "Textures 9 of 12" (or "Textures 12") while the
  look is on, its tooltip naming the first eight that don't and why (`textureProblemWords`: "not found where Unity looks",
  "can't read this PSD: save it with Maximize Compatibility"…). No toast, no dialog, nothing over the model.
- **Not shown, and why**: textures embedded in an FBX (Unity uses them only once extracted, as files the search then
  finds); DDS and KTX (GPU formats); the legacy external materials' `Materials/` search; anything but base color,
  normal, alpha and sides (metal, smoothness, emission, detail maps: the look is for seeing the model, not lighting it).

## In a merge

A binary conflict whose versions render (models or images: `rendersVersions`) opens on its versions to keep
(`choice`) and shows each side against the base, and the base, through the diff viewer (docs/features/merge.md). A
model's cards hold a still of it (`modelThumbnail`: drawn once through a renderer of its own, read back at once, let
go, as a viewer's is: "The view") and what its side changed since the base (`ModelSinceBase`, the panel's rows, risks first).

## Sandbox

`scripts/sandboxes/models.sh` builds `models@local` (workspace `/tmp/uvcs-models`): a changeset per case above (a
re-export, wrong units, a turn, a pivot, hierarchy edits, material slots, a sculpt, a polycount, UVs, added and deleted
models), a branch of model changes and a pending one. Then, on /main: a skinned GLB character (`Scout.glb`) whose takes
change (a shorter `Wave`, a new `Jump`), a `.gltf` whose geometry is in the `.bin` beside it (`Barrel.gltf`), import
settings changed in a `.meta` alone (the crate's `globalScale`, the robot's `Wave` clip cut past the end of its take),
and `/main/conflict-lamp`, which conflicts with /main on `Lamp.glb` when merged. Then textured props, one per way Unity
finds materials and textures (`models/texturedModels.ts`: textures beside the model and in a `Textures` folder of its
own or its parent's, a TGA, a `.mat` remap with a PSD base map and a PNG normal map, an alpha-clipped double-sided leaf
card, a glTF's images beside it and a GLB's inside it, a texture missing), all painted in code. Its FBX files are ASCII,
written by `testing/asciiFbx`, which tests use too; its glTF ones are three.js scenes written by GLTFExporter
(`models/gltfModels.ts`, with a `FileReader` stand-in for Node); its `.meta` files are Unity 6.3's
(`models/unityMeta.ts`: ModelImporter for FBX and OBJ, glTFast's ScriptedImporter for glTF and GLB).
