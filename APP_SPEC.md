# Quest 3 XR World — Rebuild Specification

Paste this entire file into a build prompt to recreate **Quest 3 XR World** as it exists at version **0.6.43**. Treat every requirement below as a first-class product feature. Implement the numbers, math, defaults, and acceptance criteria exactly.

This is a product and engineering specification. It describes the finished app: a polished stereoscopic Meta Quest 3 WebXR world plus a desktop and mobile 3D web app, hosted on Grok Build, with a full backend API and a Streamable HTTP MCP server at `/mcp`.

---

## 0. How to use this prompt

Build the complete app from this specification. Do not ship a skeleton, a placeholder UI, or a voxel prototype.

Hard rules for the rebuild:

- Visual bar: realistic PBR, continuous heightfield terrain, stitched chunk normals, natural materials. No blocky, voxel, or cartoon styling.
- UI bar: frosted spatial glass, readable type, complete HUD. Never a bare canvas with unstyled buttons.
- World coordinates persist in `schemaVersion` 1 storage. Never reshuffle placed `(x, y, z)` values.
- The default world id is the stable string `starter-island`. Cold starts reopen that world. Do not mint a random world id on restart.
- `MCP_BEARER_TOKEN` stays on the server. No browser endpoint, HTML, or client bundle may return it.
- Unsigned Meta Quest 3 browser sessions must be able to report live pose so MCP can spawn objects in front of the headset.
- Invite use counts increase only after a verified identity receives the invited role.
- HTML and world-sync APIs send `Cache-Control: no-store, no-cache, must-revalidate`.
- Every shipped build increments the semver and appends a `RELEASE_NOTES.md` section. This specification describes `0.6.43`.

Acceptance of the rebuild is the checklist in section 16.

---

## 1. Product vision and aesthetic bar

**Quest 3 XR World** is a live, co-built 3D island that Bradley can open on desktop, phone, or Meta Quest 3, and that an AI can edit through MCP while he is inside it.

The experience must feel finished:

- First load with the shipped map opens on Shire Lane. Keep the cabin, dock and Christmas village in the separate Starter Island world.
- Desktop and mobile start in **Building Mode**. Use first person with the map closed for The Shire.
- Quest 3 VR grounds the player on the terrain, shows real controller models, and supports walk, snap turn, parabolic teleport, grab, and a stationary spatial menu opened by left Y, three metres ahead of the headset.
- New MCP spawns appear live, without a reload, and materialize with a Star Trek transporter beam-in.
- Nights are dark and starry. Sun and moon follow the real sky for London, Ontario, on the date the world is played.
- Every placed object is high detail and participates in physics, grabbing, fire, debris, and restore.

Hosted app name: `quest-xr-world`. Public URL shape: `https://quest-xr-world.apps.grok.bot`.

---

## 2. Tech stack, repo layout, build, and deploy

### Stack

| Piece | Requirement |
| --- | --- |
| Language | TypeScript, ES2022, strict |
| 3D | Three.js `^0.187.0`, WebXR |
| Bundler | Vite `^8.4.4`, output `dist/`, sourcemaps, target `es2022` |
| Server | Node `>=20`, `tsx`, `node:http` |
| Local DB | `better-sqlite3` at `data/world.sqlite` (override with `WORLD_SQLITE_PATH`) |
| Published DB | Postgres via `DATABASE_URL` (also accept `POSTGRES_URL`, `POSTGRES_PRISMA_URL`, `POSTGRES_URL_NON_POOLING`) |
| Dev Postgres fallback | `@electric-sql/pglite` and `pg` |
| Realtime | `ws` WebSocket at `/ws` |
| Tests | Vitest, plus Playwright for browser checks |
| Hosting | Grok Build published app. `cursor-app.json` declares `{ "database": "postgres" }` |

Serverless entrypoints must not statically import Vite, `better-sqlite3`, `ws`, or PGlite at module load. Those load only on the local Node server.

### Layout

```
APP_SPEC.md
README.md
RELEASE_NOTES.md
AGENTS.md
package.json
index.html
vercel.json
cursor-app.json
migrations/001_init.sql
api/gateway.ts
api/mcp.ts
api/revision.ts
api/world/revision.ts
api/world/sync.ts
api/[...path].ts
src/shared/version.ts
src/shared/schema.ts
src/shared/terrain.ts
src/shared/water.ts
src/shared/atmosphere.ts
src/shared/ephemeris.ts
src/shared/physics.ts
src/shared/templates.ts
src/shared/catalog.ts
src/shared/portal.ts
src/client/portal.ts
src/client/portalView.ts
src/shared/islandRepair.ts
src/client/playTravel.ts
src/client/catalogModels.ts
src/client/mall.ts
src/shared/composite.ts
src/shared/xrControls.ts
src/shared/xrPerf.ts
src/shared/vrControllerConfig.ts
src/client/main.ts
src/client/xr.ts
src/client/xrHud.ts
src/client/sky.ts
src/client/skyDome.ts
public/moon-lro.jpg
public/cloud-field.jpg
scripts/bake-clouds.mjs
src/client/lightning.ts
src/client/mordorStorm.ts
src/shared/mordor.ts
src/client/terrainMesh.ts
src/client/trees.ts
src/client/textures.ts
src/client/avatar.ts
src/client/props.ts
src/client/christmas.ts
src/client/hollyLane.ts
src/shared/cafe.ts
src/client/christmasTree.ts
src/client/festiveFigures.ts
src/client/rowan.ts
src/client/santa.ts
src/client/hearth.ts
src/client/torch.ts
src/client/greyAlien.ts
src/shared/runner.ts
src/shared/alienAvoidance.ts
src/client/composite.ts
src/client/transporter.ts
src/client/debris.ts
src/client/sceneSync.ts
src/client/worldPreview.ts
src/client/audio.ts
src/client/waterMaterial.ts
src/client/placement.ts
src/client/styles.css
src/server/index.ts
src/server/runtime.ts
src/server/world.ts
src/server/festivePlacement.ts
src/server/library.ts
src/server/mcp.ts
src/server/auth.ts
src/server/pg.ts
src/server/store.ts
src/server/sqlite.ts
src/server/vrControllers.ts
cursor/identity.ts
cursor/identity.dev.ts
tests/
scripts/
```

### Scripts

- `npm run dev` — `NODE_ENV=development tsx src/server/index.ts` on port `3000`
- `npm run build` — `vite build && node scripts/write-commit.mjs && node scripts/migrate.mjs`
- `npm start` / `npm run preview` — production server
- `npm test` — `vitest run`
- `npm run typecheck` — `tsc --noEmit -p tsconfig.json`

### Version constants

```ts
APP_NAME = "Quest 3 XR World"
APP_VERSION = "0.6.43"
SCHEMA_VERSION = 1
```

The in-app badge reads `/api/version`. HTML may include the current version as fallback text.

### Vercel / serverless routing

`vercel.json` rewrites every nested `/api/<group>/<action>` path to a single-level handler, because the published host does not serve those paths through `api/[...path].ts`.

- `/mcp` → `/api/mcp`
- `/api/world/revision` and `/api/world/sync` → `/api/revision`
- `/api/play/preset` → `/api/play-preset`
- `/api/worlds/{travel,open,close,rename,duplicate,delete,preview,thumbnail}` → `/api/worlds-<action>`
- `/api/worlds/:id/updates` → `/api/worlds-updates`
- `/api/objects/{update,move,delete}` → `/api/objects-<action>`
- `/api/terrain/{sculpt,paint}` → `/api/terrain-<action>`
- `/api/physics/{force,explode,restore}` → `/api/physics-<action>`
- `/api/snapshots/restore` → `/api/snapshots-restore`

Ship a concrete re-export of `api/gateway.ts` for each nested path and for each single-level alias. The runtime accepts both the nested path and the rewritten alias. A test fails if a nested route in `src/server/runtime.ts` lacks its handler file or rewrite. `/api/health` must answer even when hydrate fails, with `{ ok: false, version, phase, name }` and HTTP 503.

### Environment

Read these from the environment. Never hardcode secrets.

| Variable | Use |
| --- | --- |
| `MCP_BEARER_TOKEN` | MCP bearer. If unset, `/mcp` returns 503 |
| `OWNER_SUB` | Published owner identity `sub` |
| `DATABASE_URL` and Postgres aliases | Published persistence |
| `CURSOR_APP_ID` | Marks a published app; forces Postgres; sets Secure cookies |
| `WORLD_SQLITE_PATH` | Local SQLite path |
| `PORT` / `HOST` | Default `3000` / `0.0.0.0` |
| `NODE_ENV` | `development` enables Vite middleware. Unset is production static serving |

Local unpublished identity uses the simulated viewer in `cursor/identity.dev.ts` (`sub: "user:dev"`). A published app trusts only the signed identity header.

---

## 3. Visual system and UI

### Aesthetic

Frosted spatial glass over the live 3D scene:

- `--glass: rgba(12, 16, 22, 0.58)`
- `--accent: #8fe0c2`
- Panels, top bar, status bar, dialogs, and the jump map use `backdrop-filter: blur(20px) saturate(160%)` and shadow `0 18px 50px rgba(0, 0, 0, 0.28)`
- Interact bar, move ring, and sky badge use lighter glass (`blur(16px)` / `blur(14px)`)
- Font: Inter

### Shell (`index.html`)

Full-screen `#scene` canvas. Overlays:

- `#interact-bar`: Strike, Grab, Throw, Blast, Slash, Ignite, Reset Island. Default action `punch` (Strike).
- `#move-ring` / `#move-knob`: virtual thumbstick, 116×116 px (96 px on narrow screens).
- `#sky-badge`: two native buttons with a clock icon and time, then a cloud icon and weather. Keep them below the wrapping toolbar.
- `#vignette`: comfort vignette, hidden until enabled.
- Top bar: brand **Quest XR**, version badge, Building/Playing toggle, camera toggle, Worlds, Close World, Map, Tools, Enter VR, MR, Mute, MCP, Notes.
- `#map-card`: Island Jump Map with Satellite / Terrain / Street, canvas `640×420`, zoom, center, coordinates.
- `#build-panel`: Select, Place, Raise/Lower, Lower, Carve, Paint, Water, Speak; template and paint selects; Duplicate, Delete, Grid Snap, Ground, Undo, Redo, Snapshot; point-and-speak queue.
- `#play-hud`, `#camera-panel`, `#comfort-panel`, `#status-bar`.
- Dialogs: World Manager with gallery and a live 3D preview canvas `420×280`; MCP popover; release notes.

### Startup defaults

On boot, after session, version, and world load:

1. Mode is **Building**.
2. On Shire arrival select first person, hide the avatar, collapse Comfort and label the toggle **1st Person**. For other startup scenes the camera is **third person**. Force `mode: "third"` even if saved prefs say otherwise. Show the clothed avatar. Camera toggle label becomes **3rd Person**.
3. Keep the jump map closed at Shire arrival. Elsewhere open it and leave `#map-card` expanded (`map-open`, collapse control `aria-expanded="true"`). Default map view `satellite`, scale `0.65`, pan `{ x: 0, z: 0 }`.
4. Place the player on landmark `spawn` (or the first landmark), `standOnGround()`, using the heading below for The Shire. Outside Middle-earth use yaw `Math.PI` and pitch `-0.12`.
5. Third-person rig defaults: `azimuth 0.35`, `elevation 0.28`, `shoulder 0.55`, `distance 4.2`. Before prefs apply, use distance `5.6` on mobile and `4.6` on desktop.
6. Eye height above ground for desktop cameras: `1.62` m.
7. Connect WebSocket, start the 1-second world poll, load VR controller config.

On viewports `max-width: 800px`, collapse build, comfort, and camera panels. Keep the jump map expanded while the map is open.

Playing Mode hides the build panel and jump map and shows the play HUD.

Visitors can use Worlds and both portals. Shared writes remain restricted.

### Camera panel ranges

Azimuth `-3.14…3.14`, elevation `-0.2…1.2`, shoulder `-1.5…1.5`, distance `1.5…12`. Persist via `/api/prefs`. Mouse wheel changes third-person distance inside that clamp.

### Comfort panel

- Comfort vignette checkbox, default off. In VR, show the vignette while a move stick is active and the box is checked.
- Turn: Smooth or Snap. Desktop default smooth.
- Locomotion: Smooth walk, Teleport arc, Free-fly. Desktop default smooth walk.
- VR thumbsticks follow the VR controller config, not these desktop selects.

---

## 4. Default world, terrain, grounding, and map

### Optional Middle-earth environment

Implement `middle-earth` according to [the asset contract](docs/heightmap-worlds.md). Create a separate schema 1 scene with geographic landmarks, the heightfield, sea, solved hydrology and the authored Shire village. Keep the generic island scatter, portal, festive scenery and mall exhibits out of Middle-earth. Use the existing catalog for subsequent placement. Owner travel opens or creates a saved world. Visitors use their tab's scene cache and local slots. Keep snapshots and local edits isolated across switches.

- Share the decoded grid through `sampleHeight` and add existing sculpt deltas. Use constant-time bilinear samples and finite differences for walking, thrown bodies, placement, terrain following and editing. Index dock candidates separately. Check the 72 m radius against current positions every frame. Keep moving bodies active across the boundary. Sample support and water together and give each free body one vertical update. Release unsupported bodies from any height. Respect rotated bottom offsets. Patrols use live walker coordinates. Recheck stacks at any distance when either transform changes or the support is destroyed, including during the crush fade. Retain buoyancy in the ocean, rivers and lakes.
- Track the seven runtime assets under `public/worlds/middle-earth/`. The production build must serve identical bytes. Test startup with a fresh production build, independent listening ports and confirmed process exits on restart.
- Cover the full heightmap square with 8 × 8 roots. Split by player distance down to 12 m tiles with 24 × 24 cells. Collapse alternate edge indices at 2:1 joins. Pool meshes and buffer attributes, cull by bounds, rebase the group, and disable terrain shadow casting. Blend the baked maps, triplanar gneiss and fading fine grain in one PBR pass. Use a separate indexed batch for inland water, animated with sky reflections. For Middle-earth only, multiply `min(0.00045, 0.00013 + fogDensity * 0.012)` by `6144 / worldSizeMeters` when the loaded grid exceeds 6,144 m. Keep the base density for smaller, equal or unknown sizes. Verify quarter density on the 24,576 m grid, including when the weather reaches the cap.
- Acceptance requires the starter scene to load with no bundle, round-trip travel from all menus with assets installed, matching CPU/browser grid heights, correct north and east orientation, watertight boundaries across ring changes and rebases, visible mountain silhouettes, dry lake holes, working terrain edits, undo, redo and snapshot isolation. Lower terrain by more than 2.6 m beneath a prop, throw a dry crate into water and crush a support beyond 72 m. Check contact and buoyancy after each change. Check 72 and 90 Hz on physical Quest hardware separately from desktop tests.


### Minas Tirith and the White Tower in Middle-earth

Use the schema-1 layout in `src/shared/minasTirith.ts`. Face +X from Mindolluin. Set the rear seam at (2270, 30, 3452). Give the seven half ellipses east radii of 105, 91, 80, 69, 58, 47 and 36 m, scaling their north and south radii by 0.92. Rise from 30 to 180 m in six 25 m increments. Grade the interpolated heightmap before edits, end all grading by X 2396 and leave the Anduin triangles and bed intact. Reproject cliff detail using the graded normals.

Build weathered ivory ashlar walls with battered buttresses, crenellations, arcaded flanks and bastions. Alternate the five intermediate gatehouses at ±0.62 radians from east with seven treads each. Pack the terraces with 175 houses, varied slate gables, hipped roofs and small domes. Add tapered pilasters between buttresses on tiers 2–6 at near and mid detail. Open the iron-bound leaves inside the Great Gate at (2375, 30, 3452). Run the central fractured rock prow from X 2304 to a tip at X 2368, Y 178. Keep the central walk at Y 178 and break its edges into an uneven crest, vertical ribs, stepped ledges and a broader root. Use grey-beige rock with irregular fissures and cool dusk highlights. Leave room to cross the first terrace behind the gate. Climb ten 20 cm steps from the prow to the summit arch. Centre a patterned circular court on (2295, 180, 3452) with a rippling basin, pale bare White Tree and buttressed Hall of the Kings. Raise the octagonal White Tower at (2286, 180, 3438) with ribs, paired lancets, eight slender corner pinnacles and a dark octagonal slate spire with a needle tip reaching Y 252. Divide the tall Hall and tower windows with dark stone mullions and add transoms at near detail. Add tree and star banners and use the shared night uniform for warm windows and braziers.

Install the lower three tiers, upper three tiers with prow, and Citadel as separate fixed fortress objects with six, six and four supports respectively. Add the three templates and two landmarks once, respecting removals, portal transfers and saved coordinates. Confirm rotated strikes, individual post visibility across detail changes and independent collapse on the third support loss. Verify dry, clear arrivals 8 cm above the apron at (2389, 30, 3452) facing the gate and court at (2301, 180, 3455) facing (2295, 3451) in XZ. Raycast the passage, paving, stairs and spire sightlines.

Switch cached geometry at 190 and 680 m and cull at 4,200 m. Enforce `MINAS_TIRITH_BUDGET` for all three intact objects per eye, including the fountain and supports. Limit near to 110,000 triangles and 24 calls, mid to 31,000 and 21, far to 3,800 and 10. Check daylight and dusk from the Pelennor, both flanks and the court. Verify Quest frame time separately.

### Minas Morgul

On the shipped Middle-earth grid, run `seedMinasMorgul` after Osgiliath. Reuse the final `cirith-ungol` template and dispatch by exact object ID before the Cirith tower fallback. Keep schema 1 and the 128-template ceiling. Respect portal transfers, existing objects and arrival marks on reload. Keep the current alphabetical Teleport sort. **Minas Morgul** stands at (2885, 139, 3470) looking toward (2930, 3386). **Morgul Bridge** stands at (2898.5, 143.84, 3454) looking toward (2937, 3386). Resolve the deck height before grounding players who arrive from below the bridge.

- Anchor `morgul-span` at (2900, 137.4, 3435) under a 52 × 10 m three-arch span. Slope the southern 19 m of deck from 146 to 142.58 m to open the sightline from the south bank. Keep the river open beneath it. Add horned guardians, pale asphodels, dead trees, mist and wet scree along the approaches.
- Anchor `morgul-road` at (2898, 161, 3386). The ascent goes west from (2900, 3404) to (2870, 3404), north to (2870, 3386), then east. Leave the road centre open beside 37 instanced marching soldiers, black standards and a mounted leader.
- Anchor `morgul-gate` at (2940, 169.8, 3386) facing west. Frame its pointed arch with two high swept blades. Start both leaves open and use the shared door interaction on desktop and XR. Block the opening when closed. Climb 41 steps east to 178 m, then 60 north to 190 m.
- Anchor `morgul-tower` at (2990, 190, 3380). Surround the tapered shaft with fourteen lesser towers and fluted curtains. Swing only the head through ±70° over 78 seconds. Build up a green glow, then raise a soft 174 m signal, hold for about six seconds and fade. Keep weathered masonry visible through the green light.

Apply local grading before terrain deltas. Share the slab, lamp, curtain and frame coordinates between rendering and physics. Register green lamps once per assembly in ShireLighting and share the eight real lights. Collapse on the third broken support. Remove support, blockers and lights on destruction and rebuild them on restore. Verify seeding, dry teleports, walkability and mesh clearance through the tower entrance, river depth, saved edits, gate state, light removal, weapon and blast damage and restoration in `tests/minasMorgul.test.ts`. Crossfade four strictly decreasing triangle tiers at 180, 485 and 1500 m with 8 m hysteresis and hide beyond 4400 m. Measure all assemblies together with the beacon active and keep near cost within 110,000 triangles and 26 submissions.

### Osgiliath

Reuse the schema-1 `cirith-ungol` template for four fixed objects selected by ID. Seed `osgiliath-west`, `osgiliath-east`, `osgiliath-great-bridge` and `osgiliath-stone` once, respecting existing objects and portal transfers. Keep the template count at or below 128. Verify dry, unobstructed arrivals 8 cm above **Osgiliath** at (2390, 12, 3640) looking east and **Osgiliath Bridge** at (2565, 14, 3640) looking west.

Grade both banks from z=3605 to 3678 before saved edits, blending the perimeter over 16 m. Preserve the Anduin channel and confluence. Check the 8.2 m quays, southeast terrace, stepped access, damaged landings, cobbled approaches and 18 m tower court. Build 30 ruined houses and six taller shells, four pierced arcades, fallen drums, banners and broken statues in stained ashlar. Carry the 15 m wide road from x=2400 and 2546 over a five-span alignment on pointed piers. Grade the west approach down from 12 m at arrival to 11.36 m at the abutment, then rise along a sine curve to 14.7 m at x=2431 and stay level to the broken lip. Raise the east half from 13 m to 15.2 m. Derive pier heights and walking support from the same deck profile. Carry two surviving arches per bank over pointed cutwaters with a single solid vault under each surviving span, projecting wedge stones, a continuous string course and broken parapets. Match deck support to the jagged central breach, roughly 49 m wide, with exposed ribs and drowned masonry. Set the Tower of the Stone at (2575, 18, 3655) with a two-storey arcaded drum, a ribbed slate dome split open toward the river, a smaller domed hall and a walkable lower chamber with an empty pedestal.

The west crown can hide the breach at arrival. Verify clear sightlines to the water at (2473, 3640) from (2473, 16, 3588) and from eye height at (2447, 3640). Check the west approach for open sky above the full six-metre street from X 2372 to 2400. Collapse the southern corner house at the west arrival and leave the last northern gallery bays open. Mix cellar ruins and stepped wall returns with hollow upper storeys and pierced river façades. Use slipped courses, scattered ashlar, fallen drums and short grass at the street edges. Frame the crossing with pierced watch turrets on chamfered piers. Use partial arch rings, tilted cornices and scattered voussoirs below the breach. Keep the walking lanes clear between the damaged margins. Vary limestone course heights, joint spacing and wear. Use a repeating height field for normals, with independent runoff and moss across blocks. The broken bridge houses have arched returns, and the parapets lose courses towards each fracture. Use local diffuse daylight and haze to separate the limestone from the valley and distant storm. Fade the effect to zero before Minas Tirith. Preserve the global clock, weather and water simulation.

Register 36 braziers on the four assembly roots. Use six on each bank, twelve on the bridge and twelve at the tower, including four on the drum. Keep the bowls, moving flames and baked light on masonry in the existing batches through far detail. Drive emission with the shared daylight fade. Rank sources before limiting the halo batch to 384 and use the shared eight point lights. Verify that crossfading tiers do not double the sources and that destroying a site removes its lighting, collision and walking surfaces. Test a weapon strike and nearby explosions against the bridge piers, then restore the bridge and verify support.

In `tests/osgiliath.test.ts`, check walking support and mesh headroom along both streets, decks, quays, water steps and tower entrance. Check swimming depth, pier and wall collision, individual support loss and third-hit frame collapse. Select cached detail at 148, 480 and 1,450 m with 8 m hysteresis, 20 m prefetch and a 0.45 s fade. Hide at 4,200 m. Require decreasing triangle counts, at most 110,000 near triangles and 26 calls across all four sites, and fewer than 400 impostor triangles. Verify frame time separately on Quest 3.

### Cirith Ungol and Shelob’s Lair (unreleased)

Use one schema-1 template, `cirith-ungol`, to stay within 128 templates. Seed four fixed objects once on the Middle-earth bake. Resolve `cirith-stairs`, `cirith-tunnel`, `cirith-pass` and `cirith-tower` by object ID for geometry, support and collision. Preserve existing coordinates, deletions and portal transfers. Each assembly selects its own cached tiers at 235, 610 and 1,600 m with 9 m hysteresis, 24 m prefetch and a 0.45 s crossfade. Cull at 4,900 m. Check decreasing costs, at most 110,000 triangles and 26 calls combined at near detail, and fewer than 400 triangles for the impostors. Verify 72 fps separately on Quest 3.

Grade the height grid before saved edits using `cirithUngol.ts`. Leave the Morgulduin untouched. Match the ash and cliff normals to the cuts. Project the rock texture across steep slopes. Use faulted faces with recessed shelves and cellular cracks on the Straight Stair. Grade one grey scree slope between the hairpins. Check the 2.65 m Winding Stair flights for visible chipped risers, continuous stone kerbs, retaining faces and supported 4.46 m turning platforms. Check continuous ramp support and clear headroom from **Straight Stair** at (3120, 306, 3490) over the chipped steps and **Winding Stair** landing (3400, 525, 3460) to **Torech Ungol** at (3518, 662, 3470). Cut only the bore through the portal slopes at x=3520 and 3760. Keep the mountain surface above the enclosed chamber and four blind galleries. Check the cave floor separately from the roof in support queries. Reserve the exact **Shelob's Lair** arrival at (3620, 685, 3453) for the lower floor even when coming from a higher site. Face north toward the eight-legged spider. Animate alternating pairs of legs, abdomen and head from elapsed seconds. Keep the uneven gravel banks, bones, cocoons and sagging silk clear of the central walking strip. Concentrate irregular grey silk strands and alpha-tested torn sheets at the east exit. Check for a swollen wrinkled abdomen, overlapping armour, glossy clustered eyes, hooked fangs and tapering legs with coarse backlit bristles. Past the entrance, fade sun, moon, hemisphere and environment light to a fixed cave ambient of `0.045` that does not follow the time of day. The mouth keeps the outdoor light and blends across 28 m. Headlamp and torch light must reach the cave walls.

Exit at (3760, 718, 3510) and verify a dry **Cirith Ungol** arrival at (3805, 730, 3530) facing the horned crown. Check the second standing view from (3800, 731.8, 3534) toward (3850, 800, 3490). Both views must clear the pass walls and terrain toward the lantern, projecting arch and both statues. Stagger the thrones at z=3514 and 3516.5 to separate their silhouettes. Align three battered octagonal tiers with straight buttresses, stepped cornices, crenellations and recessed slits below the split crown. Check each 5.75 m black-grey Watcher for three fused vulture forms, heavy talons and cool edge highlights against the wall. Follow the cleft and steps to (3868, 758, 3512). Block the rock walls, three-headed Watchers, battlements and keep, leaving the arch passable. Synchronize four breakable piers with the structure mask and collapse the tower on the third loss. Check both directions of travel and all five arrivals in `tests/cirithUngol.test.ts`.

### Fangorn Forest and Treebeard (unreleased)

Seed the fixed assemblies `fangorn-wood` and `fangorn-treebeard` once on the Middle-earth bake. Keep schema 1, existing objects, removals and portal transfers intact. Use the polygon and deterministic layout in `src/shared/fangorn.ts` for both rendering and collision. Keep solid trees east of x=−620, reserve the full river widths and a dry walking strip, and retain all sampled elevations and hydrology. The island already skips generic vegetation. Blend litter, humus and moss over the inner 25 m before applying saved terrain paint. Check saved height deltas against the terrain mesh.

Teleport to **Fangorn Forest** at (−300, 850) in XZ looking up the trail, and to **Treebeard** at (−330, 805) facing north. Check dry ground, the view to his eyes, and 1.65 m clearance on both sides of the routes from (−560, 1277) and (−580, 970). Block trunks, major roots, logs, boulders and Treebeard through the fixed assembly collision path. Leave an open glade near (−170, 720).

Instance six ancient tree forms with sloping root fans and split leaders. The two similar forked trunks share a mid-tier mesh. Check the canopy from below for overlapping, alpha-tested leaf sprays and fine grey-green lichen. Scatter small curled brown and olive leaves in uneven drifts among twigs on stable world cells and flank the trail with moss cushions and ferns. At (−545, 1258), check for broken leaf clusters on the low fork and look across the Entwash for muted brown-green ripples, mossy stones and shrubs on both banks. Keep this local tint and decorative scatter independent of the water triangles and collision. Use a local screen-door crossfade at 20, 43 and 88 m, retaining solid branches through the first two tiers. Soften distant trees and ground with local mist. Crossfade the whole stand at 690, 960 and 1,600 m and hide it at 3,700 m. Treebeard stands at (−330, 45.1, 790), faces south and breathes, sways and blinks on a deterministic clock. Check his roughly 14 m silhouette, twisted grey-brown bark, root toes, twig fingers and leafy crown. From the arrival point, check for knots and twisted root strands on the limbs, a heavy brow, recessed eyes, a knotted nose and a visible mouth above ragged tufts of moss, lichen and leaves. Switch his tiers at 32, 68 and 115 m and hide at 200 m. Check decreasing triangle counts, a combined near budget below 110,000 triangles and at most 26 calls per settled view. Verify 72 fps on Quest 3 separately.

### Weathertop (unreleased)

In Middle-earth, grade Amon Sûl around (−3970, −2490) in `HeightGrid` before saved edits. Hold y=86 through radius 27 m and blend into the original surface by 130 m. Retain the original East Road ground at z=−2355. Use the measured route in `src/shared/weathertop.ts` for the ledges, packed earth, landings and stair support. Walk the full 392 m from (−3970, −2375) through three flights of 35 steps with 20 cm risers. Check both verges and the open southern entrance.

From 160 m south, check the uneven tops of the southern ring walls against the sky and the pale trail against dry olive and straw grass. Keep the natural rock faces irregular with tilted lips, vertical joints and diagonal faults. Fade the heath material from 167 to 235 m independently of the height blend. At the summit, check for chipped masonry, scattered rubble, weeds between partly buried flags and a scorch halo around the fire. Keep the arrival and centre clear.

Seed the fixed `weathertop-ruins` assembly once. Teleport to **Weathertop** at (−3970, 86, −2482) looking north through the surviving arch. Keep the court open, with broken ashlar courses, twelve carved piers, fallen drums, a cairn and a small fire with a single light limited to 22 m. Match damaged piers to collision and collapse on the third lost support. Crossfade the instanced tiers at 150, 540 and 1,650 m with 9 m hysteresis and a 22 m preload band. Hide the two-triangle silhouette at 5,200 m. Keep the near assembly below 85,000 triangles and at most 22 calls. Both counts must decrease at every tier.

### Bree visual checks (unreleased)

At the West Gate and on Bree-hill, retain readable olive and russet leaf clusters in afternoon shade. Inspect the street and inn forecourt at grazing angles for continuous staggered granite, soft mortar and wet patches spanning atlas repeats. Inside the Prancing Pony, use one instanced batch of soft additive cards with depth writes disabled for swaying flames, coals and sparks over charred logs. Keep the existing 35 m cutoff and two local lights.

### Erebor, Dale, Ravenhill, Lake-town and Smaug in Middle-earth

Keep the saved pivots, support masks, collision plans, terrain grading, local Long Lake/Celduin hydrology adjustments, and deterministic `smaugPose(seconds)` orbit in `src/shared/erebor.ts`, seeded once via `src/shared/ereborSeed.ts` with Teleport arrivals for `Erebor Front Gate`, `Dale`, and `Lake-town` while preserving `Erebor Peak`. Use landmark LOD thresholds of 170, 780, 1,800 and 5,200 m (near, mid, far, and two-triangle impostor) with instanced repeated parts and unified physics/destruction. From Lake-town at 530 m the Front Gate retains its carved galleries, giant dwarf guardians, and cool charcoal-granite crags. Dale uses varied weathered slate ruins and walkable stone bridges over the extended River Running. Lake-town stands on dense timber stilts with decks at y=29 over y=26 water, frosted roof ridges, instanced amber windows and lanterns, and six moored boats.

Smaug is a four-limbed wyvern (~65 m nose-to-tail, ~55 m wingspan) orbiting counterclockwise around Erebor Peak (radius 1,000 m, altitude 1,230–1,300 m, 15–25° inward bank) with alternating wingbeats and glides and periodic chest/throat glow plus particle fire breath. Use one skinned draw per mesh tier with strictly decreasing LOD triangle counts (near 4,382, mid 1,840, far 812, impostor 2 tris; +1 draw while fire jet is active).

### Rivendell and the Council of Elrond in Middle-earth

Use the schema-1 layout in `src/shared/rivendell.ts`. Retain landmark 18 at (−1068.759, 246.54, −2511.088) with its original camera metadata. Rotate local coordinates −120° about Y so +Z crosses the Bruinen northwest and +X runs downstream. Seed the house, gardens, long bridge and `council-of-elrond` once on the shipped bake, including pre-0.6.22 saves. Use the installed templates to respect removals. Apply terrain grading before sparse edits and leave saved placements and baked hydrology unchanged.

Build three halls with concave patterned slate eaves, branching arches, open loggias and a slender illuminated spire. Frame the 35 steps to the 7 m high main terrace with fountains. Fit two short arched footbridges over the channels at local X ±26. Centre the two-storey open lattice pavilion at (−48, 25) and the 12 m radius Council court at (48, 10). Set sixteen seats around a low stone pedestal with a half-circle of arches behind them. Use pale ashlar, damp lower courses, weathered wood, warm emissive traceries and lanterns. Cluster gold, amber and russet foliage with conifers on broken, mossy cliffs. Animate downstream foam streaks, grazing reflections, white plunge foam and rising spray on two multi-stage cascades. Continue each under the arcades into the existing river. Bend and flare the lower ribbons over staggered ledges. Fade their ends into animated foam rings fitted to the sloping Bruinen and dim spray and streaks with the night uniform. At near and mid range, add three smaller cascades beneath the side vaults. Carry the terraces on deep arched retaining walls with flared piers and step mossy buttresses into the slope. Scatter irregular groves across the cliff rim, flanking ridges and bank while preserving both arrival courts.

Check both arrivals 8 cm above dry, level decks with no wall or furniture overlap. Face local (−17, −29) from the original mark and (48, 10) from (48, 6). Verify the 176 m crossing from local Z 26 to 202, its 9 m crown, intact riverbed, open space under the arch, landings, tread heights, wing walls and the upper pavilion walk at 6.8 m. Use saved transforms for physics. Keep seven house, six garden and four bridge supports in stable mask order. Remove broken instances across tier changes. After three losses remove that assembly and its collision independently of the landscape.

Use cached batches with detail changes at 190 and 680 m and cull at 4,200 m. Enforce `RIVENDELL_BUDGET` including all three intact assemblies, supports, foliage, rocks, water and mist. Allow 110,000 triangles and 23 calls near, 31,000 and 21 mid, 3,800 and 10 far per eye. Verify stereo frame time on Quest hardware separately.

### Black Gate and Towers of the Teeth in Middle-earth

Use the schema-1 layout in `src/shared/blackGate.ts`. Place the Morannon at (2680, 31, 1880), local +Z toward the Dead Marshes. Seed the wall, doors and two tower objects once without moving saved placements. Keep the Black Gate and Towers of the Teeth arrivals at local Z 92 and 210 facing the doors. Grade the ash approach into the existing slope and end grading by Z 164. Tint the approach with grey-brown dust, cracks, gravel and scattered stones. Fade the tint across the flats by local Z 400, extending only the central tongue to Z 550. End the rear tint by Z −164. Verify unchanged marsh heights and normals. Check that both arrivals are dry, outside collision geometry, 8 cm above terrain with normal Y above 0.94, and facing the centre seam. Keep the centre path clear to the closed leaves. Respect deletions on reload even if both landmarks have been removed.

Curve the 54 m curtain forward 16 m across the 288 m span. Keep the 10 m core opaque at every tier. At near and mid range wrap both faces with plate courses, horizontal straps, ribs and downward spikes projecting up to 10 m. Fit 9 m teeth, near rivets and a supported rear walk at local Y 49. Frame the two 24 m wide, 7 m thick reinforced leaves with 74 m bastions. Check both faces for daylight through seams at each LOD. Raise each 144 m ribbed shaft on an 18 m spur with a 23 m base radius, hooked collar, dusk-lit slits, 11 m neck radius and a flared 19 m radius crown of teeth. Bury the overlapping cliff skirts into the mountain and ground the scree and forecourt boulders. Use twelve heavy bevelled buttresses around each tower and eight on each bastion. Limit openings to narrow straight ember slits in every third bay. Omit arched trim. Reuse the mountain gneiss and CC0 slate, stone and dirt maps.

Keep the plates, doors, bastions, tower shafts and spikes black iron. Bound the brightness of the grain and rain streaks, vary roughness and metalness with ash, and pick out worn edges, rivets and bosses in cool charcoal. Check that horizontal bands and buttresses read against solid plates in daylight. At night add cool fill scaled by the surface colour and a grazing highlight at all tiers. Strengthen the slit embers at near and mid range. Check the crowns and ribs against the dark mountain.

Verify independent fortress damage for the wall, doors and each tower. Keep the six wall supports and four per other assembly in stable mask order. Hide broken instances through tier changes. On the third loss remove that assembly including its dependent geometry, collision and decks. Check the rear walk, blocked passage at the doors and cleared passage after their destruction. Use the saved yaw and scale for movement and strikes. Switch cached detail at 180 and 640 m and cull at 4,200 m. Check the distant silhouette at 2–4 km. Enforce `BLACK_GATE_BUDGET` per eye including all supports (110,000 triangles and 18 calls near, 31,000 and 18 mid, 3,800 and 8 far). Verify Quest frame time separately.

### Barad-dûr in Middle-earth

Use the schema-1 plan in `src/shared/baradDur.ts`. Seed the fortress base, tower and crown once at (5380, 27, 1420) with a shared −45° yaw. Keep the Barad-dûr and Eye of Sauron arrivals on the southwest approach at local Z 110 and 320. Preserve moved objects, deletions and the bit order of each assembly’s supports. Render the spur, spiked curtain, vault, glowing channels, ribbed tiers, blade horns and two-faced fiery lens with cached geometry. Reuse the stone, slate and moss PBR maps. Keep jagged rock low against the curtain. Build three steep terraces ending at 20, 40 and 62 m, with upper radii 57, 54 and 48 m. Step inward to the 24 m radius shaft with nearly vertical buttresses, unequal spikes and ribbed tier edges at 115, 167, 214 and 240 m. Use streaked charcoal masonry, faint cool grazing highlights, ember slits and weathered iron. Splay both black iron doors outward with three studded bands, spikes and raised portcullis teeth. The paired blades rise to local Y 280 around a 39 × 19 m fiery Eye at local Y 267.

Drive the Eye from elapsed seconds with a 32-second yaw cycle and two smaller vertical sweeps. Batch the additive halo and beam with the lens. Expand the light quads only in the shader so they cannot intercept tools. Use the Eye’s world direction and origin for a terrain vertex tint, clearing light strength each frame before ticking intact assemblies. Share the night glow curve across terrain, beam and cloud tint (off at +6° sun altitude, full at −4°). Expand the soft beam half-width from 12 m by 0.115 m per metre along the scan, interpolate lateral distance in metres and fade to zero by 1,300 m. Project a soft highlight 160 m along the scan onto existing sky cloud density. Keep Mordor weather unchanged. Check slit pupil visibility from 1–2 km and beam alignment at night. Flow and pulse the crusted channels in near and mid views and pulse merged lava strips at distance.

Use shared fortress stone physics for each 480,000 kg assembly. Verify the 12 energy damage threshold, 18 energy support threshold, three-post collapse and persistence of broken post masks through LOD changes and culling.

Verify both named destinations face the tower on gentle dry terrain outside the lava. Check grading at 116 and 170 m against the bake. Verify the clear 10 m approach, 0.18 m paving, gate roof support, outer circuit at radius 103 m and collision with intact towers. Check both faces of the Eye and the silhouette at 5 km. Switch detail at 180 and 640 m, then cull at 5,200 m. With all three intact assemblies in view, stay within `BARAD_DUR_BUDGET` per eye (100,000 triangles and 16 calls near, 30,000 and 15 mid, 3,000 and 7 far). Verify frame time separately on Quest.

### Isengard in Middle-earth

Use the schema-1 plan in `src/shared/isengard.ts` at (−810, 990) in Nan Curunir. Seed four fixed assemblies and the Isengard and Orthanc landmarks once on the shipped map. In new and upgraded saves, land at (−810, 55.08, 1064) and (−810, 55.08, 1017) respectively on unedited ground. Face Orthanc and restrict fallback searches to the open south avenue. Preserve deletions on reload and leave Starter Island unchanged. Grade the 55 m plain, six excavations and southern approach before terrain edits. Shade irregular ash patches, worn wheel tracks and dark pit beds on the terrain. Blend the worn dirt road into grass at its shoulders and omit radial stripes. Preserve the river and saved object coordinates.

Fuse four broad tapered piers around Orthanc’s core with faceted ribs and one tall slit on each outward diagonal. Darken the recessed faces at every tier and flare the four horns from 77 m to 94 m. Project a 7.6 m wide south balcony at 69 m over the closed entrance and 20 steps. Resolve support at the reachable height where the balcony overlaps the stair. Build the 96 m radius ring with 8 m thick battered masonry, a 12 m walk, parapets, buttresses and an open south vault flanked by matching buttresses under a continuous parapet. Line the steep banks with rock cuts and timber shoring. Include ladders following the pit grades, recessed mine entrances, six cranes, three sheds, six stacks, glowing hearths and carts. Mine entrances imply depth and have no playable underground space. Reuse Shire CC0 maps for stone courses, slate facets, dirt, rock and timber. Merge by finish and instance the breakable supports. Use the Helm’s Deep damage thresholds. Select tiers at 140 and 500 m and cull at 4,200 m.

Batch view-facing smoke quads into one draw per emitting assembly for the six stacks and three pit mouths. Increase puff size by up to 39% and opacity by up to 34% between 90 and 260 m. Drift and fade them in the vertex shader and omit both batches beyond the middle tier. Use local night shading, a vertex attribute for reflected firelight and terrain shading around intact hearths and pit mouths. Keep other regions’ lights unchanged.

Acceptance requires dry arrivals, an unobstructed 8 m avenue through the gate, terrain support in the pits and ray agreement at the stair, landing, balcony and wall walk. Check that destroyed assemblies lose support and broken shafts stay hidden across tier changes. Verify all four assemblies together against `ISENGARD_BUDGET` in `src/shared/xrPerf.ts` and inspect the silhouette at 1–3 km on the headset.

### Helm’s Deep in Middle-earth

Use the schema-1 layout in `src/shared/helmsDeep.ts`. Seed five structures and two Teleport landmarks once on the shipped map. Preserve placed coordinates. Face north from the culvert at (−1381, 2345), with east along +X and uphill along +Z. Keep the stream bed open under the wall, the dry ramp landing and the rear stair approach. Apply saved edits after local grading.

Build the 13 m battered Deeping Wall with staggered stone courses, an arched drain with an iron grille, crenellations and 28 rear steps. Connect six sloping vaults and a parapeted flagstone deck to the recessed timber gate below the five-bay hall. Batter the keep walls and step the radial buttresses up the straight-sided 67 m Hornburg tower to its crenellated crown. Leave separate road and stream openings through the 127 m Dike. Sample the graded bed beneath the broad, irregular banks, taper both openings, partly bury the rubble and cut a 1.15 m ditch on the north side. Share the bank profile with intact walking support. Extend the western wall to local X −47 so the parapet enters the cliff. Recess the crystal-lined blind grotto into broken cliff strata with instanced rock supports. Merge static meshes by finish, use metre-scaled ashlar joints with Shire stone grain and neutral rock relief, and keep breakable shafts instanced. Switch at 105 and 460 m and cull at 4,200 m.

At the two closer tiers, hang six forest-green horse standards (1.62–1.88 m wide and 3.35–3.89 m long) from short crossbars. Pin the tops and animate the hems with the shared wind clock. Animate 26 torch flames at night. Use the Shire halo batches and the same eight shadowless point lights, with sources relative to each structure anchor. Allocate instance colors before compiling either glow batch, even with zero terrain pools. Add night-only amber spill to the gate, hall, tower crown and wall using local stone coordinates. Hide flames by day and drop fixtures and standards at 460 m. Vary the masonry tones, stain the lower courses and fit irregular slabs along shared angled seams. Fade ripples into the banks and add froth at the culvert. Limit slope-aware water reflections and terrain shading corrections to the gorge on the shipped map.

Use the bridge support calculation with yaw, scale and step clearance for the wall, stairs and causeway. Exclude these fixed assemblies from terrain following and damage deformation. Keep all five as heavy five-HP stone structures. Ignore torch ignition and impacts below 12 adjusted energy. Cap ordinary damage at one HP per hit. At 18 energy break struck shafts and save the bit mask in `brokenPosts`. Collapse at three broken supports or depleted health. Include support extents in splash checks and the full structure in XR targeting.

### The Shire in Middle-earth

- Enable the authored village on the matching The Shire landmark bake. Use the metre offsets from (−6253, −2215) in `src/shared/shire.ts`. Blend the hill, garden pads, Party Field and millrace into bilinear heights before adding sculpt deltas. Sample normals at 0.5 m locally. Project the feathered Catmull–Rom lane mask into the terrain shader, respecting user paint. Append a flat 14.2 m lake to decoded hydrology for the same indexed rendering, wading and buoyancy queries.
- Add The Shire to Worlds on desktop and Quest. Use the same first-person lane view for the shortcut, spawn and landmark camera. Sample ground at (−6249, −2241), initially Y 20.082097920554283. Use yaw π − 0.31 and pitch 0.165 radians, widening the portrait field of view to at most 104°. In VR apply yaw to the rig and keep head tracking free. Preserve the fallback overlook on alternate bakes.
- Migrate the active library once using `shire-0.6.7` in SQLite world metadata and the exported Postgres catalog. Save the previous world first and preserve Starter Island, edits and user objects. Reopen the saved selection on subsequent boots.
- Seed Bag End, twelve varied smials, the Green Dragon, the watermill and double-arch bridge as 16 fixed building templates and objects, plus the hill oak and Party Tree. Keep the original `shire-field` marker for these placements. Upgrade surviving tree templates in place. Use `shire-gardens` for the second installation. Preserve moved, damaged and deleted objects, template isolation and schema 1. Use shared four-point structural hits, HP, debris and save/restore. Hold the bridge at water datum until destruction. Support walkers and dropped bodies across its 4 × 16 m footprint at local height `2.65 − 1.45 (z/8)²`.
- Use eleven sets of cached Poly Haven WebP albedo (sRGB), normal and roughness (data) maps from `public/textures/shire` with repeat wrapping and 4× anisotropy. Use metre-scale UVs, share finishes per building tier, and skip image loading in Node. Blend grass and dirt normals, colour and roughness with the lane mask, using red for coverage and green for ruts. Respect terrain paint.
- Verify recessed painted round doors of about 1.95 m (2.15 m at Bag End) after object scaling, curved retaining walls, turf eaves and brick stacks. Check the inn's thatch dormers and porch, the mill's slate roof and paddle spray at water level, and both rings of wedge-shaped bridge stones and bevelled parapet caps. Tag glass meshes with `userData.shireEmissive` set to `window` or `lantern`. Keep the four damageable supports independent of the static finish batches.
- The full layout has 390 persistent objects. Count 16 buildings, 54 trees, 14 vegetable plots, 30 flowerbeds, 84 hedges, 66 reed beds and 126 props including the fences, gates and walls. Five lane splines and twelve doorstep paths use the terrain material. Preserve each bed, section and prop as a separate physics target with material-specific debris and portable items defined in `src/shared/shire.ts`.
- Use `ShireBatches` to instance merged meshes by kind, finish and distance tier. Keep individual raycast surfaces in the object hierarchy. Animate wind on flexible vertices and use daylight to dim lantern glass. Except for willows and hawthorn hedges, use tree cutoffs of 37/104/290 m and garden and prop cutoffs of 19/54/112 m, with simplified branches and leaf cards for distant trees and crossed cutouts for distant static props. Cull by frustum and distance.
- Use tapered, forked bark tubes and a shared procedural 2048 × 1536 sheet of twelve 512 px botanical cutouts. Check beneath the Party Tree for open spaces between heavy boughs and verify that no solid crown appears at any tier. Cover a dark, closed hedge core with angled foliage at the sides, top and ends. Check pink and white blossom, narrow hanging willow leaves, wind movement, and layered foxgloves, lupines, daisies, hollyhocks and lavender at the fences and smials.
- Instance willow bark and hanging ribbons in two draws per tier and hedge sections in one. Use depth-writing alpha tests, wind flex and complementary screen-door fades per instance. Keep one invisible proxy set per root during overlap. Switch willows at 28 and 70 m with 8 m overlaps and hide at 220 m. Switch hedges at 22 and 46 m with 6 m overlaps and hide at 180 m. Allow 3 m of proxy hysteresis. Check willow budgets of 1,400/450/175 triangles and hedge budgets of 300/110/50 in `tests/shireModelLod.test.ts`. Check that radial and tangential willow curtains overlap below a rounded crown at all tiers. Vary hedge height and tint by world position. Keep the same hedge face on both tiers and the raycast proxy when a section moves. Check adjoining sections from the side and above.
- Draw nearby lawn tufts in one instanced batch on the Shire bake. Jitter crossed cards on a half-metre grid around the viewer, skip lanes and submerged terrain, fade from 7 to 22 m and refresh ground samples after sculpting. Keep this ground cover out of the saved object list.
- Verify Bag End’s terraced beds, ruffled cabbages, fluted pumpkins and bean teepees in dark dirt with timber edging. Use weathered wood on pointed pickets, pitched mailboxes, curved barrel staves and furniture. Pin the swaying laundry to the rope. Keep iron lantern cages separate from the glass instances tagged `userData.shireEmissive = "lantern"`.
- Use `nightGlow(S) = 1 − smoothstep(−4°, 6°, S)` for emissive glass, warm halos and spill. Preserve pane centres before merging. Check Bag End’s gate, every round doorway, the inn porch, mill yard and both bridge approaches. Use deterministic position and time for gentle flame flicker. Keep one instanced draw for terrain and facade patches and one for billboards. Resample terrain after edits.
- Reuse eight shadowless #ffb46b point lights with inverse-square decay and 23 m range. Rank nearby sources with a forward preference every 0.2 s or after 1 m of camera travel. Follow moved objects, drop destroyed sources and switch off at full daylight. Keep the 72 m physics focus unchanged.
- Enforce `SHIRE_BUDGET` in the automated spawn test with a square 90° single-eye colour pass. Test day and night, including residents, lawn instances, light pools and halos in the village count. Limit village submissions to 140,000 triangles and 132 calls, and village plus terrain, ocean and inland water to 280,000 triangles and 241 calls. Exclude sky, HUD, shadows and the second eye from this deterministic check. Check the 72–90 Hz goal separately on Quest 3.
- Batch procedural masonry, plaster, timber, turf, glazing, metal and thatch by finish and instance breakable supports. Cache near, middle and far models at 32, 95 and 360 m cutoffs. Animate the wheel at 0.29 rad/s and drift smoke near chimneys. Keep the pass exterior-only.
- Trace all lane and doorstep splines for dry footing and grades below 0.62 m/m, including the spur ending at the dry mill loading yard. Verify the green paneled door, gate and bench at Bag End, all six door colours along the lanes, flat water beneath the rotating paddles and an uninterrupted walk across both arches to the inn. Destroy the bridge and check loss of deck support, then round-trip via Starter Island and check that damage persists and no Shire objects or templates appeared there.

### Gandalf the Grey

- Keep the `shire-gandalf` template and `shire-gandalf-grey` identity in `src/shared/shireGandalf.ts`. Express stops and lanes in Shire-local metres. Pass a world-space terrain sampler and current bridge availability to the point and segment checks. Check both endpoints, the unblended Shire bounds and dry footing along each segment. Verify that removing the deck blocks the crossing.
- Build the 1.88 m +Z-facing figure with `createGandalfRig()`. Share a 33-bone skeleton and vertex-tinted 512 px procedural colour, normal and packed roughness/metalness atlases across three indexed skins. Use one draw per skin. The three tiers have 5,600, 1,393 and 298 triangles including equipment. Enforce limits of 5,600, 1,400 and 300 in `tests/shireGandalf.test.ts`.
- For both resident types use `shireModelLod.ts` with the shared character band. Crossfade from 7–9 and 27–29 m on the same skeleton, then fade out from 118–120 m. Apply 1 m hysteresis to animation tier changes. Use complementary screen-door coverage and isolate each fading skin’s uniforms while sharing textures. Raycast visible skins only.
- Use low-contrast cloth maps with mirrored UVs that preserve texture width across each panel. Layer tapered grey locks, a drooping felt hat, folded coat, cloak, hood and fringed scarf over the robe. Bind the staff to the right hand and the pipe to the mouth under the jaw. Expose eye, brow, mouth and bowl bones, near blink and smile morphs and a fading near label. Dispose geometry and skeleton with the rig and release the shared material after the last user.
- Inspect the near face from eye level. Project the 256 px lower-right quadrant of each atlas in bind space across the head, lids and nose. Check forehead and frown lines, crow’s feet, eye bags, cheek and smile folds, blue-grey irises, catchlights and blinking lash edges. Layer alpha-tested fibres over opaque locks at three depths. Check the grey felt brim, woven sleeves, cloak and scarf under daylight.
- Call `GandalfAnimator.update(dt, input)` with seconds and the current clip. Move the root along local +Z at the supplied speed in m/s. Blend gesture controls over 0.4 s before solving the arms and legs. Verify a 1.04 m stride with stationary alternating feet and one staff plant per cycle. Use `groundOffset` for local contact heights and `lookAt` for world or local gaze.
- Exercise idle breathing, walking, chuckling, looking around, tipping the brim, bowing to a hobbit, acknowledging the player and recovering from a bump. Use `smoke` with optional `seated` for the six-second pipe cycle. Check that the pipe reaches the lips and returns to the left hand. Trigger `sparkle` for a single harmless burst. Schedule gestures and reactions in the caller.
- Check near poses every frame and sample mid/far at 18/8 Hz. Limit near effects to three smoke rings and eight sparks with world-space drift. Dispose the animator before the rig. Verify contacts, interrupted transitions, clearance and effect reuse in `tests/shireGandalfAnim.test.ts`.
- On Middle-earth only, seed one grounded Gandalf on the mill lane at local (8, −41), falling back to dry lane points after terrain edits. Use the independent `shire-gandalf` landmark marker. Preserve transferred IDs, deletions and existing anchors. Keep the marker out of Teleport and the template out of placement shelves.
- Sync a single client-local `ShireGandalf` root outside generic settling, with a nearby “Gandalf” label. Above 6° solar altitude, visit the millpond bank, bridge, Green Dragon, Party Tree and Bag End. Pause for looks, smoke and sparks. Exchange bows, waves and chuckles with passing hobbits. From 6° through −6° smoke beside the regular on the inn bench, standing on the approach if the bench is gone. Below −6° stay 1.6 m in front of Bag End’s door until dawn.
- Use the hobbit lane graph, western bypass, edited ground, porch and live deck. Validate steps, lateral offsets, grips, releases and recoil against dry segments and Shire bounds. Recover locally from lost support. Tip the hat or nod for 2.3 s on entry within 5 m. Require a new approach and a 45 s cooldown before another greeting. Advance elapsed frame time in steps of at most 100 ms, catching up at most 5 s after suspension. Sidestep within 2.2 m and brace on the staff after contact. Apply organic physics without injury, fire or debris. Verify recovery, migration and long simulations with and without the bridge in `tests/shireGandalfLife.test.ts`. Include Gandalf in both Shire view budgets.
- In a square 90° single-eye view at 4 m, measure 5,602 triangles and 2 calls for the near skin and label. Interrupt smoke with sparks to exercise all eleven sprites together (5,624 triangles and 13 calls). Enforce `SHIRE_GANDALF_BUDGET` at 5,624 triangles and 13 calls. Test sustained proximity at 20 and 2 fps and repeated crossings of the greeting radius.

### Shire residents

- Seed the `shire-hobbit` template and 26 world objects `shire-hobbit-0` through `shire-hobbit-25` only on the Middle-earth Shire bake. Store the profile name, grounded anchor, starter flag, hobbitIndex and hobbitSeed. Use the independent `shire-hobbits` landmark, skip existing and transferred IDs, and defer installation if the 128-template or 4,000-object cap would be exceeded. Verify that reopening a pre-resident Shire save preserves prior deletions and never duplicates or replaces residents. Preserve roster order, unique names, integer seeds and distinct physical appearances. Store local favourite spots in metres. Resolve homes against the twelve holes, Bag End, mill or inn and gardener assignments against existing `vegetables` or `flowers` sites.
- Build a +Z-facing rig from each profile with `createHobbitRig`. Share a 20-bone skeleton across three indexed skinned bodies and share vertex-tinted 512 px material atlases across residents. Keep headless creation independent of canvas. Share triangle and joint indices by body variant and share medium and far skin weights. Keep individual proportions, colours and skeletons. Release shared buffers after the last matching user and cached hand tools and material after the last rig.
- At the closest tier, shape the jaw, cheeks, nose, nostrils and eye sockets with warm vertex shading. Use a curved lid and brow strip with an iris tile and blink morph. Layer twisted curls, fit alpha-tested strands over each instep, taper lapels, add pocket welts and shade pleats. Use shared albedo, bump and surface maps for woven cloth, leather, foot hair and polished brass without additional submissions.
- Place vegetable gardeners on local +Z facing inward, beyond the 0.91 m rail by 0.78 times standing height plus 0.055 m. At right flower borders use local (−2.11, +0.92) m facing diagonally inward through the open path end to avoid the pickets. Approach from the lane, bound avoidance and recoil at work, and turn before pushing the barrow parallel to the rail or down the flower path. Resolve old rear anchors in the client without rewriting saved coordinates. Sample all seven gardeners at 0.1 s intervals over 40 s and verify skinned bodies and tools clear the border during weeding, digging, watering and barrow work.
- Use the same distance fades as Gandalf. Verify 1,800–2,200, 600–650 and 150–166 triangles respectively including any close prop and label. Allow one body submission per visible tier plus a close prop and label. Measure the resident group separately at shireArrival with the square 90° camera. Allow at most 45,000 additional triangles and 25 calls. Check cold arrivals at +25° and −15° and sample every 0.1 s for 120 s by day and 260 s at night. Verify four visible residents when looking back toward the inn after nightfall. Keep the full production directory under 48 MB including source maps (50 MB hard limit).
- Pass player distance to `updateNameplate` for a hidden initial label that fades between 5.5 and 7 m. Drive upper lids with `setBlink`, attach tools to hand sockets and sample `smokePuff()` for the visible pipe bowl’s world position. Allow up to two temporary smoke sprites per nearby pipe. Dispose the animator before the rig.
- Call `HobbitAnimator(rig, profile, blendSeconds)` with `new` and update every frame in seconds. Sample poses every frame, at 18 Hz or at 8 Hz by tier. Integrate ground distance even on skipped frames. Move the root separately along +Z at the supplied speed. Verify fixed stance feet on level ground for walk and wheelbarrow with a stride of half the standing height.
- Verify finite poses for idle, walk, dig, weed, water, wheelbarrow, smoke, chat, wave and stumble. Blend from the displayed pose over 0.3 seconds by default. Support normalized stumble progress or a three-second recovery. Check seeded blinks, smooth world or local gaze limited to 55° yaw and 25° pitch, and rising pipe smoke.
- In `ShireHobbits`, sync a single live root per resident outside generic props and settling. Preserve walking progress during ordinary refreshes. Route on sampled lane and footpath splines with A*, using the terrain sampler, porch and intact arched deck for support. Cull against desktop or both XR frusta and suspend simulation beyond 120 m.
- Use the millpond bounds and edited terrain. Require ground above 14.2 m by more than 0.25 m, checking 0.6 m to either side on both axes near the pond. Allow crossings on the intact deck within 1.35 m of its centreline and 8 m of its midpoint. Verify seeded starts and correct unsafe saved anchors in memory. Sample A* links and off-lane connections every 0.25 m or less. Route around the west end at local x = −59 when the bridge is missing. Recheck walking steps, grabs, releases and final positions after avoidance, tool motion, facade limits and recoil.
- Place eight facing pairs 1.25 m apart on the Green Dragon porch and approach, local x = −16.2 to −3.65 and z = −76.4 to −73.25, with the seventeenth guest on the bench at (−9, −74). Use the first five places for daytime regulars. Simulate all 26 residents at 0.1 s intervals through day, dusk, night and sunrise on fresh and saved worlds with submerged anchors. Check ground under simulated and rendered positions, transitions, intact crossings, missing-bridge detours and clearance from scenery and porch posts.
- Above 6° solar altitude, cycle gardening tasks, sit and smoke at benches, walk and pause for paired conversations. From 6° through −6° gather 17 guests at the inn while others return home. Below −6° verify that 22 fade away at their doors, four remain near the lanterns and everyone returns at daylight.
- Test head tracking within 8 m, front-facing waves within 5.5 m with a 16 s cooldown and avoidance within 2.2 m. Desktop and XR grabs, impacts, bumps and explosions use live poses. Keep movement and reactions client-local. Return a physical impulse with full health, no fire, destruction or debris for every force kind. Recover over 2.5 seconds and resume the schedule. Run `tests/shireHobbitLife.test.ts` alongside the rig and animator tests.

### Stable world identity

- `STARTER_WORLD_ID = "starter-island"`.
- In an empty library create **Starter Island** with that id and preset `starter-island` before opening Middle-earth when available.
- Restarts, serverless cold starts, and hydrate fallbacks reopen `starter-island` or the stored `activeWorldId`. Never call a random id generator for the default world.
- `world.worldId` on the starter world is `starter-island`.
- Max saved worlds: `24`.

### Biome defaults

```
seed: 1337
treeLine: 26
snowLine: 38
amplitude: 62
waterLevel: 1.15
preset: "starter-island"
```

Other presets use seed `2000 + preset.length * 17`.

Biomes: `water`, `sand`, `grass`, `forest`, `alpine`, `snow`, `asphalt`, `rock`.

Paint kinds: `grass`, `rock`, `snow`, `sand`, `asphalt`.

### Terrain math and streaming

- `CHUNK_SIZE = 32`, `CHUNK_RES = 32`. Where a finer terrain chunk meets a coarser neighbour, the finer shared edge follows the coarser edge so mountain slopes stay watertight.
- Height is a continuous function `sampleHeight(x, z, biomeRules, terrainDeltas)`.
- Starter island uses `islandHeight`: island mask, meadow, alpine peak, beach, plus islets near `(210, -160)`, `(-240, 190)`, and `(180, 230)`. The alpine peak has sculpted ridges, exposed textured rock above the tree line, a snow-covered summit and snow-filled gullies; use natural irregular snow boundaries and continuous terrain.
- Presets: `starter-island`, `archipelago`, `alpine-valley`, `calm-ocean`, `object-mall`.
- Chunk meshes stitch edges and normals. Terrain LOD resolution: 32 within 2 chunks (64 for refined height grids), 16 at three chunks and 8 at four. Keep the café shoreline at 32 or higher. Reuse buffers by resolution and collapse fine boundary indices onto coarse vertices.
- Carve and Fill accept an optional precision level from 1 to 10, default 1. Radius in metres is `6 * 2 ** ((1-level)/3)`. Below 2.5 m, promote only affected chunks from 33×33 to 65×65 height samples by bilinear interpolation. Keep paint at 33×33. Infer resolution from array length, share boundary samples and match intermediate vertices to adjacent coarse edges. Preserve refined data in local edits, shared saves, undo and reload. Rebuild a newly refined nearby mesh once, then patch dirty vertices. Include the chosen precision in each queued stroke sample.
- Load chunks in a radius of ±4 around the player. Vegetation ±3 chunks, 10 samples per chunk. Ground detail ±2 chunks, 16 samples per chunk.
- Floating origin: when `|player - origin| >= 256`, snap origin to chunk-rounded coordinates and keep meshes in `world - origin`.
- Ocean: `PlaneGeometry(2400, 2400, 48, 48)` lying flat at `y = waterLevel`. The ocean stays horizontal. A vertical ocean sheet is a defect. Keep turquoise shallows and deep blue water. Use animated waves and Fresnel weighting to reflect the live sky gradient, clouds, solar and lunar discs, lightning, Milky Way and meteors at glancing angles. Share the sky shader function and uniforms, with local glints and no reflection render target. Individual star points and world geometry are separate from this sky reflection.
- Grass: procedural 512×512 albedo and 256×256 bump, repeat 28×28. Terrain shader mixes rock, snow, and sand by slope.
- Trees: procedural oak and pine with bark, roots, branching, leaf or needle cards, and wind sway. Instanced forest plus placed tree objects. Oak when the site is not snowy and the hash exceeds `0.62`; otherwise pine.
- Water sources flow downhill into ribbons and basins.

### Starter island contents

Spawn search: scan `z` from 52 to 68 and `x` from -20 to 6, step 2. Keep the last point whose height is between `waterLevel + 2.5` and `waterLevel + 7`. Fallback `(-10, height, 58)`. Landmark id `spawn`, name **Island Overlook**.

Seeded objects, grounded with `sampleHeight`:

- Shore Cabin at `(-2, 46)`, door, porch lantern, porch switch
- Supply Crate near spawn
- Shore Rock at `(8, 74)`
- Shore Dock at `(0, 84)`, y at least `waterLevel + 0.2`
- Cove Rowboat crate at `(4, waterLevel + 0.15, 92)`
- Scattered starter oak and pine trees
- Spring water source at `(18, -6)`, flow `1.2`

Landmarks: `spawn`, `cabin`, `dock`, `overlook` (Alpine Peak), `christmas`.

### Christmas village

On preset `starter-island` only:

- Center `{ x: 6, z: 158, radius: 36 }`, snowy ground, reachable from the starter shore by Quest teleport. The default teleport arc reaches 52 m, so the crossing can take more than one hop.
- Snow-dusted fir with glass baubles, warm twinkling lights, wrapped gifts and a faceted gold star; retain its original location and destruction/restore behavior. Keep the lights and snow particles.
- Preserve the five cottage IDs, saved positions, existing yaw and corner post damage. In index order, build Lingonberry Lodge (red heart and canopy), Evergreen House (garland balcony), Frostflower (blue snowflake and hanging lights), Gingerbread Bakery (striped awnings and star) and Starlight Clock House (clock and bell tower).
- Use the shared chalet.webp texture atlas for timber, fieldstone and illuminated room views. Include snow drifts, icicles, shutters, lit eaves, evergreen swags, door wreaths and chimney-local smoke. Cache each model, batch fittings by breakaway section and omit fine geometry beyond 38 m. Keep supports individually targetable and roof halves separate for collapse.
- Arrange four timber stalls in an arc facing the tree at (-1,169), (3.65,171), (8.35,171), (13,169) in world X/Z. In order, stock Cocoa with mugs, Toys with toy soldiers and parcels, Baubles with ornaments and Candles with lit candles. Give each a painted sign, striped canopy, lanterns, garlands and an illuminated star. Cache and batch geometry, and reserve 2.7 m around each initial location from generated trees.
- Staff the counters with four animated elves in matching uniforms. Cinnamon stirs a mug, Tinker lifts a wrapped present, Opal turns and polishes a bauble and Wick touches a burning taper to a candle. Leave the centre of each counter open for their work. Use articulated sleeves and mittens with fixed-length elbow bends. Periodically look toward players approaching from the front within 5 m.
- Parent each worker and its tools to its booth. They follow moves, disappear on destruction and return on restoration with no separate save records. Use cached models, reduced detail and 10 Hz animation from 12 m, and hide elves at 45 m.
- Seed missing stalls in existing Starter Island saves without moving existing objects. Each booth and its display form one movable cabin physics body with four breakable corner posts at local X ±1.46 and Z ±0.83. Retain moved positions, damage and destruction across reloads. Reset Island restores booths. No shopping or inventory system is implied.
- Render local snow with one GPU point field of 3,400 flakes, rising to 5,200 during snow flurries and rainstorms. Vary drift with wind, wrap trajectories, soften edges, fade near the eyes and replace ordinary sky precipitation within 30 m of the village. Flakes ignore controller rays.
- Use world-space terrain UVs and a 1,536-square single-channel bootprint mask spanning 56 m. On grounded snow within 27 m, alternate feet at 0.55 m intervals with 0.106 m lateral offsets. Skip glides, airborne segments and jumps over 1 m per frame. Within 70 m, fresh snow fills prints over about a minute and accumulates over 100 seconds, 2.5 times faster in flurries and rainstorms. Visually raise snow by up to 5.9 cm on terrain and 7.5 cm on market roofs. Preserve terrain physics and saved coordinates. Keep snow state local through chunk rebuilds and clear on reload or world change.
- Add one movable, destructible grey alien wearing only a red Santa hat with white trim. Use textured grey skin, glossy almond eyes, long articulated limbs and a bouncing pompom. Seed the village-grey template and xmas-grey actor in new and legacy starter worlds. A saved X/Z of (6, 166.4) activates the patrol. A builder placement stops the run. A Gravity Gun release onto terrain grounds and uprights him and resumes the run immediately. The patrol uses the whole Christmas Island, interior and shore, and stays on land while avoiding houses, trees, fires and other obstacles. A release onto a roof or other raised surface leaves him visible at that height. Cottage, cabin and lodge roofs support objects and creatures dropped there. Keep moved and destroyed states across reloads.
- Follow the shared closed Catmull-Rom route around the cottages and through the market at 3.15 m/s using Unix time. Use the moving position for blast distances. Clear procedural trees along the route, follow terrain, articulate knees and feet at 1.7 strides per second, suspend during VR manipulation and hide the running model beyond 75 m from the village centre.
- Four stone hearths with shifting flames, glowing coals, drifting smoke and rising sparks.
- A harnessed reindeer and two elves (Holly and Pip, carrying a lantern and a present) stand beside the original figures on the main island; copies stand by the Christmas Village tree. These three figures are building templates. Rowan, the detailed Christmas Village toymaker, joins the two elves on Christmas Island. `starlight-rowan-v2` is the same character at 7,856 near triangles and is available to Place and MCP without replacing the original `starlight-rowan`. `starlight-rowan-v3` is the ultra-low-tri version at 4,944 near triangles and 3,704 far triangles, also available to Place and MCP without replacing the earlier Rowans. `starlight-rowan-v4` is the Lite version at 3,320 near triangles and 2,296 far triangles, also available to Place and MCP without replacing the earlier Rowans. Santa Claus is a sculpted `santa_claus` character with velvet, fur, leather, spectacles, a layered beard and a toy sack. Existing `custom_composite` objects named Santa Claus keep their id, position and rotation and upgrade to `santa_claus` on load.
- Use the dedicated festive rendering and placement modules; preserve existing objects and avoid duplicate placements.
- Stable object ids: `xmas-grey`, `xmas-market-0…3`, `xmas-tree`, `xmas-cottage-0…4`, `xmas-fire-0…3`.

### Grounding invariant

```
groundY(x, z) = max(meshHeightAt(x, z), waterLevel)
player.y = groundY(player.x, player.z)   // standOnGround
```

`meshHeightAt` bilinear-samples the rendered chunk and falls back to `sampleHeight`. The player, avatar, peers, spawned props, and VR rig all use this height. The character stands on the terrain or water surface, never buried and never left at y = 0 under the island.

### Jump map

The expanded jump map shows landmass, water, downhill water paths, landmarks, and the player marker. Click teleports. Views: Satellite, Terrain, Street. Zoom and Center controls. On high-DPR phones the map must draw land and water, not a solid blue canvas.

### Christmas Café Island

- In the Starter Island preset, form a separate snow island centred at (112, 158) with a 46 m outer radius, a gently rolling rim and a level village plateau. Keep water between it and the existing Christmas Island. Place the `holly-lane` landmark at (112, 138) looking toward +Z.
- Install 56 independent objects with stable IDs once per island save. Preserve existing object positions and respect portal transfers, later deletions, movement and damage. The landmark records installation. The nine designs belong to the shared Holly Lane department and remain available in other presets.
- Compose the arrival around two garlanded picket fences, bows, snow banks, low lanterns, warm light pools and winding wheel tracks. Put the café on the left, with a walkable entrance, a sign, divided windows, a counter, an espresso machine, shelves and seating. Add a star-topped spruce and parcels, porch houses, inns, a chapel with a steeple, and snow-laden deciduous trees wrapped in lights.
- Share indexed mesh buffers across copies. Keep the shoreline chunks under the village loaded at least at resolution 32 outside the normal streaming square in Starter Island. Render the actual placed objects across the water with normal weather fog. Preserve the Object Mall visibility rules.
- Keep rooflines, main limbs, warm vertex lighting and luminous panes at long range. Use shared near, middle and skyline indices. Contract fine details over roughly 18–28 m and secondary pieces over 46–72 m before dropping their triangles at 29 and 73 m. Use the same horizontal player distance for both eyes and shadows. Fade light sprites over 28–54 m and ground glow over 16–24 m. Cap branches, overlap trunk joints and align duplicated seam vertices. Keep snow footprints separate from the original village. Avoid random vegetation in the street.
- Both Worlds menus jump to the entrance, opening Starter Island first when needed. Apply blue hour based on local solar elevation, snow flurries and desktop first person. The normal clock and weather controls remain available.

### Multi-world manager

**Spawn portals and travel**

- Both desktop Worlds and VR Y → Worlds offer direct Starter Island, Christmas Café Island, Middle-earth, The Shire and Object Mall actions. Keep saved-world cards, Return to spawn, Browse Designs and Next World. Owner travel uses the current world ID and destination preset. Resolve by preset, preferring the original starter ID then stable ID order. Create a destination only if absent. Reject stale requests. Keep revisions increasing across switches.
- During the first upgrade of each Starter Island and Object Mall save, add a `spawn-portal` landmark three metres along each positive X and Z axis from spawn. Move only obstructing objects to clear, dry ground with the same terrain-relative elevation. Preserve IDs, rotations, damage and unrelated placements. Keep generated vegetation off the approach. The landmark records that migration is complete.
- Draw a two-sided, brass-trimmed arch with a glowing animated surface and destination label. Teal leads to the mall and gold to the island. Use a 45-degree yaw, a 2.16 m wide passage and a 0.96 m deep trigger. Every player can activate it. Arm outside the door, suppress repeated requests and let the straight aisle bypass the trigger.
- Render a live 320 × 544 view of the opposite spawn inside the arch. Resolve the owner’s actual saved destination with the same selection logic as travel. For solo players use the cached destination when present, otherwise the built-in preset. Load scene data on approach. Never open the save or change the active world to preview it.
- Share the real arcade, landscape, ocean, vegetation and object builders. Render nearby intact props, animated models and current lighting in a separate scene. Use a head-relative off-axis camera from either side, a single texture for both eyes, an 18 m cutoff and caps of 18 updates per second in XR and 30 on desktop. Restore the prior render target and XR flag even on errors. Keep the animated rim, fallback surface and trigger independent of preview availability. Release preview resources on arrival.
- When a player enters the doorway in XR, capture each Gravity gun’s held ID, pivot offset from the player and rotation. Rotate both the pose and the grip offset into the destination heading. Preserve the original hand and reach. Pause grip simulation during travel, clear stale throw velocity, then reattach before processing trigger release. A release in transit falls on the destination side. Ordinary menu travel does not transport objects.
- Accept at most two unique grips on travel to the opposite preset. For shared travel resolve the objects from server state, promote procedural vegetation, remove world-local anchors and preserve identity, scale, health, parts and edits. Validate the entire transfer in a staged world before writing both saves together and announcing arrival. Reject stale movement writes. Store absent IDs in optional schema-1 `portalAway` so vegetation, exhibits and village structures are not regenerated. Clear those markers on return. Render transferred village decor with its corresponding catalogue model and authored yaw.
- Position players at spawn before building destination chunks, reset the floating origin, clear transient movement and debris, and compensate for the tracked headset offset. Close the VR menu and clear teleport and jump state. Handle HTTP, WebSocket and polling arrivals consistently. Discard stale poll responses and keep the selected template.

Open the desktop dialog immediately. Visitors see all three shortcuts without requesting the private gallery. Dispatch VR travel before checking builder permissions. Next World alternates between presets for non-owners and opens the opposite preset when the owner has only one saved world. Report failed travel in the dialog or VR menu.

For visitors and co-builders, or if the owner travel request returns 401 or 403, switch destinations in tab-local scenes keyed by destination. Start from the visible scene and load missing built-in presets from an isolated memory store. Keep local placements, damage and grip transfers across visits. Stop shared sync, pose updates and world writes during solo travel. Reload discards solo changes and rejoins the shared session.

Owner-only library actions: create, open, close, rename, duplicate, delete. Close World saves a screenshot thumbnail and returns to the manager.

World cards show name, preset, updated time, object count, and thumbnail. Selecting the card image previews the saved world. Owners can click its name or Open to enter.

Thumbnails are `data:image/(jpeg|png|webp);base64,...`, stored up to 180,000 characters.

Presets offered at create time: Starter Island, Archipelago, Alpine Valley, Calm Ocean, Object Mall.

MCP mirrors list/create/open/close/delete. Rename and duplicate are HTTP owner actions.

Hydration must tolerate legacy catalogs and worlds missing arrays. A bad saved payload falls back to a usable starter world. Startup must not crash.

---

## 5. Sky, astronomy, and weather

### Day length

```
DAY_SECONDS = 2880
HOURS_PER_SECOND = 24 / 2880
```

One in-world hour is 2 real minutes. A full day is 48 real minutes.

On each fresh atmosphere, `timeOfDay = random() * 24` and weather is a weighted random pick. Do not always start at 10:30 Clear.

### Observer and celestial placement

Sun and moon use the real date and this observer:

```
London, Ontario
lat 42.9849
lon -81.2453
timeZone America/Toronto
```

Sample `skyFrame(timeOfDay)` every 1/120 game hour and interpolate normalized directions each frame. Reset on clock jumps. Render the gradient, Sun, Moon and global clouds in one 24 × 12 back-facing sphere draw at far depth with view rotation only, so both eyes see the sky at infinity. The Sun has a 0.010 radian radius, limb darkening, atmospheric glow and warmer light at low elevations. Map the NASA LRO disc onto the Moon with a 0.014 radian radius for headset visibility. Orient the terminator using solar direction and phase, leaving faint earthshine on the dark side. Scale both halos and water glints by disc radius. Mask stars within 0.016 radians of the lunar centre.

### Island lighting

Use one hemisphere light for cool sky fill and subdued ground bounce. Blend daylight smoothly across solar elevations −10° to +12°. For daylight factor D, cloud cover C and cloud-attenuated lunar light M, set base hemisphere intensity to 0.055 + D × (0.405 + 0.075 C) + 0.085 M. Add a cool sky and ground contribution (#7895cd and #414f69) weighted by 1.05 × nightGlow(S) in linear light, retaining the local Shire daylight boost. Scale the existing environment map by 0.012 + D × (0.168 − 0.055 C) + 0.016 M, including in portal views. Keep ACES exposure at 0.64 + 0.36 D + 0.045 M before lightning.

For solar altitude S and lunar altitude L in degrees, use independent directional lights in every preset and portal view. Multiply each intensity by smoothstep from 0° to 6° of its own altitude. Sunlight uses (0.52 + 1.96 × max(0, sin S)) × (1 − 0.82 C), blending #ff924c to #fff2dc from 1° to 22°. Moonlight uses #b8cef7 at (0.22 − 0.10 × smoothstep(1°, 6°, S)) × max(0, sin L) × illuminated fraction × (1 − 0.75 C). Only indirect lunar fill M includes the twilight factor smoothstep(0°, 7°, −S) in addition to lunar sine, illumination and cloud attenuation.

Use the brighter direct source for the single PCF shadow map. Both lights target the same texel-snapped player X/Z at player Y from 140 m away. Use ephemeris azimuth and altitude, raising only the shadow caster to at least 6° to bound shadow length. Portal previews use both lights without shadows.

Keep Holly Lane’s amber glow local to the storefront, windows and decorations. Feather its night fog between 30 and 46 m without a village-wide light override. Check shadows in clear daylight, overcast, blue hour and moonlight, including the approach to the café.

### Night, stars, clouds, weather

- Nights are darker and atmospheric, with a visible star field: 800 field stars and 1,600 fainter points clustered along the Milky Way at optical infinity in one draw. Reuse the cloud texture at fixed celestial coordinates for a mottled band and dust lane. Fade the band in moonlight. After 7–17 dark seconds show a tapered meteor for 0.52–0.91 seconds, then wait 14–46 dark seconds between streaks. Fade stars near the horizon, in daylight and behind clouds. Mask them behind the Moon.
- Clouds: sample a packed 512 × 512 repeating height and slope texture at two wind-driven scales plus one offset for self-shadowing. Blend coverage with weather, brighten sunward edges, warm the clouds at sunset and illuminate them during lightning. Avoid per-frame geometry uploads and volumetric ray marching.
- Weather states: `clear`, `partly_cloudy`, `overcast`, `misty_fog`, `light_rain`, `rainstorm`, `snow_flurry`. Legacy names `fog`, `rain`, and `snow` normalize into those states.
- Start weights: clear 0.22, partly cloudy 0.24, overcast 0.14, misty fog 0.10, light rain 0.12, rainstorm 0.08, snow flurry 0.10.
- Transitions only move to adjacent states. Blend lasts `45 + random()*30` seconds. Time between changes is `180 + random()*180` seconds.
- Rain: 700 segments. Snow: 500 points. While rain is visible, pick an active cloud for a branching blue-white lightning bolt. Pulse the bolt, clouds, sky and terrain together using the same return strokes as Mordor. Attach the bolt to the player-relative weather group. Use one reusable additive mesh. The first strike occurs after 5–13 seconds in rainstorms or 12–20 seconds in light rain. Subsequent strikes occur every 12–25 seconds or 35–70 seconds respectively. Cancel lightning when rain stops or local snow replaces rain.
- Only on `middle-earth`, keep a permanent storm independent of global weather. Sample the 4,096² heightmap in world metres. Trace the Ash Mountains, close the eastern plain beyond Nurnen, then follow the southern and western Shadow ridges. Use clockwise X/Z coordinates in metres. The cloud outline starts at (2810,3420), (4430,1710), (4980,1120), (5520,1040), (6120,1400), (6300,1930). Ground lighting starts at (3190,2550), (3670,2310), (4800,2320), (5120,1120), (5680,1060), (6300,2100). Inside that ground mask, terrain is barren ash and basalt, and grass, flowers and trees do not spawn. Both continue through (7740,2110), (7440,2830), (7130,4080), (7220,4900), (6900,5630), (5960,6120), (5200,6280), (3660,6220). Close the cloud outline via (3360,5780), (3160,4880), (2990,4280) and ground lighting via (3110,5780), (3310,4880), (3100,4000), (3210,3400). Smoothstep ground coverage from 180 m outside to 180 m inside. Keep the Dead Marshes, Minas Tirith, Gondor, Rohan and the Shire clear.
- Render the storm in one transparent back-face draw using a rebased box centred at (5160,975,3780) with half-extents (2800,725,2920) m. Across Gorgoroth the deck base stays at 1,180 m. Around Barad-dûr the canopy drops toward 292 m so the horns enter the underside, while a pocket over the crown keeps the base at 324 m so a summit camera stays below the cloud. The Eye lights only that underside. Compute the ray entry against all three pairs of slab planes, clamping to the eye when inside. Use the rasterized exit face for the far distance. Integrate up to nine midpoint samples over this whole interval, spacing boundaries at 0.6t + 0.4t² for t = i/9. Stop at 99.5% opacity. Bake a 128² R8 mask of signed rim distance in 5 m increments starting at −180 m. Fade in over 184 m from the displaced cloud outline. For centred coarse and medium samples n and f, shift the edge outward by clamp(310n + 165f, −240, 120) metres. Skip samples at least 120 m outside the original rim. Give upper rolls room to overhang the outer flanks by adding 165 × smoothstep(570,1200,|x − z − 740|) × (1 − smoothstep(920,1350,y)) metres to the inset, except near Barad-dûr where the bank stays full. Smooth the vertical edge over −50 to 70 m of penetration. Multiply density by min(step length / 97 m, 1.35) and clamp absorption to one. Blend folds per sample with front-to-back opacity weights to avoid stretching the texture across depth changes.
- Use a horizontal deck from 940 to 1,540 m across the whole footprint, including the tips. Generate a repeating 64³ R8 volume of overlapping lobes at three scales once on entering Middle-earth. Use drifting samples with horizontal and vertical periods of 3,300 × 520, 1,850 × 215 and 650 × 120 m. Displace the base by −145n and the top by 95n + 48f metres. Fade fine relief over 4.5–8.5 km from the centre. Compress shading smoothly around mid-grey so lightning preserves cloud detail. Keep the interior opaque from above. Composite after lakes with terrain depth testing at the weighted cloud distance and depth writes off. Shade the top dark charcoal and the underside darker with a dull red glow at (3823.9,2995.5), half intensity at 310 m, fading vertically from 990 to 1,330 m. Keep 47% of daytime ash shading at night. Budget 12 triangles for the volume and 300 for the reusable bolt, at most two calls per eye.
- Jitter six-second slots by ±1.5 seconds using world seed and strike index against the animation clock. Place 55% of strikes on the exposed northwest and west slopes of Mount Doom. Generate a seeded 64-segment channel by midpoint displacement from 1,460 m to terrain, with six jagged, tapered forks and three finer offshoots. On roughly one third of strikes, reveal a branching horizontal channel across the cloud deck over about 200 ms. Reuse one indexed mesh with 248 triangles or 300 with the cloud channel. Expand projected segments per eye using the active viewport, clamped mitres, a thin blue-white core and a soft blue-violet additive halo. Premultiply the light before blending and use the square root of the Mordor flash intensity before distance fading to keep the channel visible between peaks. Draw after the bank for viewers below, retaining terrain depth tests. Follow the initial pulse with return strokes at 84, 160 and 274 ms, fading out by 370 ms. Synchronize the local sky, ground and cloud flashes, illuminating the bank even beyond the 4.8–7.2 km bolt fade. If a frame under one second skips the flash, show a return stroke once. Light the surrounding cloud with a warm 1,780 m half-intensity radius at night. In daylight concentrate the flash within a roughly 727 m half-intensity radius and reduce the warm tint so the rest of the ceiling stays charcoal. Add up to 3.6 hemisphere intensity locally. Use a normalized byte per terrain vertex to mask a warm flash falling to zero about 2.5 km from the strike, visible from outside the rim. Inside the rim blend to 22% sun and moon, 37% environment, +0.00078 fog density and smoky brown-grey fog with a 93% sky tint. Use the same ground coverage to blend the existing hemisphere to intensity 3.2 before adding the flash. Interpolate sky from #c4d3e8 to #d0d8e1 and ground from #a6a9b8 to #afa29c in linear light with daylight D. Recompute from base lighting each refresh. Add (0.026, 0.028, 0.031) times interpolated vertex ash coverage to linear terrain albedo before rock detail, paint and occlusion. Between strikes, check that orc armour and nearby terrain remain distinct in Gorgoroth and Mount Doom shadows by day and at a darker night level without extra lights or draws. Within the footprint and 2.4 km of a strike, delay quiet low-pass filtered boom audio by distance to mid-bolt divided by 343 m/s. Respect lock and mute.
- Fog density and sky palette follow time of day and weather.
- HUD sky badge (desktop/mobile, not while presenting XR): gold clock with `HH:MM` and blue cloud with weather label. A quiet HUD toggle sits at the upper right and hides or shows the badge. On desktop, the VR HUD cards, and all VR menu pages, activating the clock or time jumps ahead 1–23 in-game hours modulo 24. Activating the cloud or weather label immediately selects one of the other six conditions and schedules the next natural transition in 180–360 seconds. Writers persist the new time or weather to the shared world. Visitors keep the change in the current session. The time control is labeled "Click for random time" and the weather control is labeled "Click for random weather".
- Server environment stores `timeOfDay`, `sunElevation`, `weather`, `skyPreset`, `atmosphereEpoch`. Clients adopt a newer server epoch so MCP weather changes apply live.
- Default stored environment before the live clock runs: `timeOfDay 10.5`, `sunElevation 48`, `weather clear`, `skyPreset alpine-morning`.

MCP: `get_atmosphere`, `set_atmosphere`, `set_environment`.

---

## 6. Meta Quest 3 WebXR and controllers

### Session

- Enter VR: `immersive-vr`, optional features `local-floor`, `bounded-floor`, `hand-tracking`.
- Enter MR: `immersive-ar`, optional features `local-floor`, `anchors`. Passthrough hides the sky and clears to transparent. Ending the session restores the sky.
- Reference space starts as `local-floor`. If session start fails, fall back to `local` and remember that floor mode is off.
- `renderer.xr.enabled = true`. Framebuffer scale `0.85`.
- Scene graph: `xrRig` parents the camera, controllers, grips, and hands.

### Grounding

On session start, stand the player on the ground, zero the camera local pose, and place `xrRig` at the player's world position relative to the floating origin, yawed to `player.yaw`.

Every VR frame:

1. Read the XR camera local position.
2. Convert the foot point under the headset with `xrRig.localToWorld`.
3. Sample `groundY` at that world XZ plus the floating origin.
4. Set rig Y with `groundedRigY`.

```
groundedRigY(terrainHeight, jumpOffset, localFloor, cameraLocalY):
  eye = localFloor ? 0 : 1.6
  desktopLift = cameraLocalY > 3 ? cameraLocalY : 0
  return terrainHeight + eye + max(0, jumpOffset) - desktopLift
```

With `local-floor`, the rig Y equals terrain height. The headset's own floor-relative height supplies eye level. The player stands on the terrain: not under the mesh, not in the sky.

Jump uses gravity `9.81`. Fly up sets vertical speed `3.2`. Reset ground clears the jump and lands.

Teleport landing places the rig so the headset, not the rig origin, arrives on the target XZ, then grounds Y.

### Controllers

Render official Quest controller models from `XRControllerModelFactory` on each grip. Do not add rectangular prism or box meshes that cover the controllers.

Each controller has a laser line to 6 m: left `0x7dffd2`, right `0xffe08a`, opacity 0.85, depth test off. A ground/object reticle is a ring `0.08–0.12`. Keep selection IDs for editing without drawing a selection box.

Gamepad indices:

| Input | Index |
| --- | --- |
| trigger | 0 |
| squeeze | 1 |
| thumbstick press | 3 |
| A / X | 4 |
| B / Y | 5 |

Quest thumbsticks use `axes[2], axes[3]` when the axes array is longer than 2. Deadzone `0.15`.

Gravity aim and carrying reach extend to 28 m on both hands. Other object aim remains at 14 m. Place targets the rendered terrain on desktop and uses the sampled ground intersection in VR. Ignore intervening props and use the same ground intersection for the VR reticle and trigger. For the fallback ground ray, bracket a crossing in up to 48 steps of 0.45 m and bisect 12 times. Default to Free Move. Preserve XYZ after adding the floating origin once. Grid Snap optionally rounds world X/Z to metres and grounds the result. Visitors create one local object. Writers submit one placement and refresh from the server.

Merge WebXR select events, gamepad press and analog index trigger values (0.60 activation, below 0.25 release) into one trigger press per hand. Retain taps between frames. Menu selection takes priority, followed by equipped devices, then custom trigger bindings. Apply visitor moves and damage locally with shared physics rules. Merge changes over incoming snapshots by world and object ID. Retain them in sessionStorage across reloads in the same tab with an in-memory fallback. Loading a save replaces that session overlay with the saved world. Never write visitor gameplay to the shared server.

With Gravity equipped or the default bare-hand interact binding, either trigger holds a world object, independent of its mass or legacy grabbable flag. Preserve the hit distance and the pivot offset from the contact point. Gravity adds a 0.3048 m vertical lift. Keep the reach fixed until manual adjustment and damp changes at 13/s. The carrying stick adjusts reach by up to 6 m/s within 0.1–28 m for Gravity and 0.1–14 m for bare hands. If bound to move, keep walking available and adjust reach only while the stick is clicked. Clamp to terrain. On gentle release, start a zero-velocity fall at 9.81 m/s². Measure the carried object's rotated extents. Collect nearby world-space mesh bounds including individual vegetation instances, excluding the released object. Land on the highest contacted support or terrain. Resolve a release inside a solid upwards. Save world position and quaternion on landing without applying throw damage. Store builder changes through /api/objects/move and visitor changes locally. Do not show a placement cylinder or transporter column around the object when it is put down.

When both guns are Gravity and only one holds an object, squeezing the free grip captures its starting wrist orientation and the object’s current rotation. Apply the wrist’s world-space quaternion delta to that rotation until the grip releases. Support repeated turns with either hand. Preserve the model’s authored rotation, including Christmas cottages and stalls. Rotate structural hit tests into the saved frame. During pickup and rotation each engaged gun connects to the object with three animated, translucent teal tendrils instead of the aim ray. An unused grip still interacts with doors and switches.

Filter tracking-space hand velocity with a 0.45 blend. Compare with the velocity of a point 0.65 m along the controller ray and hold the faster sample for up to 90 ms to capture wrist flicks. At 1.15 m/s or above, release throws along the rig-rotated velocity scaled by 3.5, capped at 24 m/s. The carrying hand’s grip during pickup launches along aim at 16 m/s or 24 m/s with Gravity. Simulate locally under 9.81 m/s² gravity. Sweep the moving centre against bounds expanded by the rotated half-extents and substep contact at up to 1/120 s per step. These are conservative bounding boxes, so concavities and sloped surfaces are approximate. Use rotated bounds, terrain normals, restitution, tangential friction and damped spin. Let a throw skid and tumble, settling onto a face. Commit the final pivot and rotation. Never apply impact damage to the carried object. Only a struck target can receive throw force above 2 m/s (speed × 5, capped at 160). Peers receive committed changes. Terrain, water, avatars and effects are outside the world-object system.

A fast swing (speed `> 2.4`, hit within 1.1 m, cooldown 280 ms) punches with force 18. Menu and rotation feedback use a 0.35 pulse for 30 ms.

The Torch has a tapered wooden handle, brass and iron bands, a glowing core, 24 animated flame and spark particles and a warm, shadowless point light with 8 m range and flicker around 10 candela. Keep the flame upright as the controller turns. Light automatically in either or both hands until switched or unequipped. The index trigger pivots the shaft forward along local −Z and extends a telescoping sleeve by up to 0.98 m over 160 ms. A quick tap completes a stroke. Hold to maintain reach, then retract on release. Keep the light and flame attached to the tip. Opening a menu cancels extension and selecting a hand cannot trigger ignition.

Stop at the nearest ray hit including terrain, limiting contact to 1.42 m. Also check 22 cm vertically above the extended flame for undersides. Ignite on new contact only. Allow a sweep to ignite successive targets. A resting Torch emits light without contact damage.

Build the four gun models in `src/client/weaponModels.ts` along local −Z. Merge vertex-coloured parts by rigid assembly. Share geometry between hands and keep transforms independent. Each visible model uses at most ten meshes and fewer than 5,000 triangles. Include ribbed grips, machined collars, vents and a rear dial with luminous markings and a moving needle.

- Gravity opens three hinged claws to meet the tendrils at 44 mm radius, 365 mm forward. Spin the collar faster while carrying or assisting rotation.
- Pulse cycles its top slide over 195 ms. Igniter spins and retracts a brass heat shield around the glowing core, with a 260 ms spin decay.
- The Rocket Launcher retracts its three-tube drum by up to 29 mm, indexes by 120 degrees and seats it over the same 500 ms as its firing cooldown. A blocked shot does not restart the cycle.
- Animate child assemblies independently of recoil and preserve the controller ray.

Each hand independently animates the weapon model with a critically damped spring. Move it back and pitch its muzzle up while preserving tracked poses, aim, hit tests and projectile paths. Limit rapid kicks to 125% travel and reset when hidden, disconnected, changing worlds or leaving XR. Use one vibration per successful action on the corresponding controller, with dual-rumble fallback. Suppress feedback for shots blocked by reload.

| Action | Travel (mm) | Pitch (rad) | Spring rate (/s) | Vibration | Duration (ms) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Gravity pickup | 8 | 0.012 | 35 | 0.35 | 45 |
| Object launch | 46 | 0.101 | 23 | 0.80 | 85 |
| Pulse | 32 | 0.075 | 34 | 0.62 | 42 |
| Igniter | 14 | 0.028 | 20 | 0.40 | 115 |
| Rocket shot | 65 | 0.145 | 18 | 0.95 | 135 |

Hand tracking is optional. Pinch/select on a hand uses the same select path as the trigger. Controller gameplay does not depend on hand meshes.

### Locomotion

Default left thumbstick: move. Default right thumbstick: snap turn.

Left stick moves in the direction pushed, relative to headset gaze, and is not inverted:

```
moveForward = -stickY
moveRight = stickX
right = (-forward.z, forward.x)
delta = forward * moveForward + right * moveRight
```

Forward is the headset look vector flattened to XZ. Default speed `4.2` m/s. `invertMoveY` defaults false.

Snap turn: engage when `|axis| > 0.7`, re-arm when `|axis| < 0.3`, default `30` degrees. Stick right turns right (`yawDelta` negative when `axisX > 0`). Smooth turn default `1.8` rad/s when that binding is selected.

Show an in-VR instruction overlay for 8 seconds:

- Left stick walk · Right stick turn
- Hold A to aim teleport, release to go
- Trigger grab/fire · Y menu

### Right A parabolic teleport

Default binding: right `a_button` (`buttons[4]`) = `teleport`. Left A is unused.

Hold A to draw a parabolic arc. Tilting the controller up sends the landing point farther. Release A to travel to the landing ring on the ground.

Arc:

- 64 points, step `dt = 0.045`, gravity `11.5`
- `tilt = clamp((pitchY + 0.35) / 1.05, 0, 1)`
- launch speed = `7 + (max(16, maxDistance * 0.62) - 7) * tilt`
- default max distance `52` m, allowed range `8…60`
- stop at ground or max distance
- arc color `0x8fe0c2`, landing ring `0xf0c27a`

### Left Y floating menu

Default binding: left `y_button` (`buttons[5]`) = `toggle_menu`.

The menu is a `2.1 × 2.29` metre plane with a `1024 × 1120` canvas, parented to the scene. Every page has a title bar with interactive clock and cloud controls showing location, in-game HH:MM, weather and version. Use the player’s world coordinates, terrain height, active preset and island masks to distinguish Starter Island, Christmas Island, Outer Islets and Open Water. Use preset names for other regions. While open, check the displayed values every 250 ms and redraw on change. Hit-test the title bar at Y 15–69, time X 363–543 and weather X 553–847. Highlight on hover. Right trigger updates the sky without firing, navigating or closing the menu. Grid buttons start at canvas Y 78, with height 58 and gap 8. Use the same dimensions for UV selection. On opening, compute the headset-local forward offset `(0, 0, -3)`, rotate by the XR camera quaternion, add the camera position, and convert through `xrRig.localToWorld`. Store the anchor in world coordinates by adding the floating origin on X/Z. Face the headset at opening using `menuFaceAngles` and rotation order `YXZ`. Keep position and orientation fixed until closed; subtract the current floating origin when rendering. Y toggles visibility.

WebXR `ArrayCamera` from `renderer.xr.getCamera()` has `parent === null`. Never call `updateMatrixWorld(true)` or `getWorldDirection()` on that camera. Those calls rebuild `matrixWorld` from local pose only, drop the rig transform, and aim the menu or the look vector at the wrong place. The same rule applies to pose forward: rotate `(0, 0, -1)` by `xrCam.quaternion`, then by `xrRig.quaternion`.

Selection:

- Right-controller laser ray hits the menu; use the hit UV to identify the command.
- Hover draws a gold cursor sphere radius `0.012`.
- Right trigger activates the hovered item on press; suppress ordinary trigger actions while the menu is open. All roles can navigate, switch modes and tools, cycle templates and paint, toggle Grid Snap, equip or clear either hand and exit VR. Show checkmarks even when hovered and report unavailable commands in the menu. Require write access for mutations and owner access for switching the shared world.
- In the Y menu, choosing Select clears right-hand equipment. Choosing Place, Raise/Lower, Lower, Carve, Paint, Water, or Speak clears both hands, enters Building mode, closes the menu, and shows the matching tool panel or a short hint. Either bare trigger applies Place, Lower, Paint, Water, and Speak at the ground point, even when the ray first hits an object. Raise/Lower and Carve do not sculpt from the trigger alone. Hold the right trigger and push the right stick forward to raise or carve, or pull it back to lower or fill, without turning. Carve always lowers or fills the terrain surface at the pointed ground, including slopes and hills, and never creates tunnel cylinders, tubes, or roofed passages. The right stick still turns when the trigger is not held. Each visible controller ray stops at the closest menu, object, or terrain hit and shows a small dot there. Unsigned Quest sessions apply these edits locally in the scene and show a short local-edit note. Rebuild terrain meshes whenever chunk heights or paint change, including edits to a chunk that already exists. During a held Raise/Lower or Carve stroke, update only the dirty chunk vertex and normal buffers in place, keep finite bounding spheres, and frustum-cull against the refreshed bounding spheres. Persist the accumulated stroke once when the trigger is released, not on every stick tick. When terrain height changes, move grounded objects and any objects stacked on them to the new surface. Do not pull grabbed or airborne objects down when the ground drops, and lift a non-grabbed object if rising ground reaches its base. Apply this during live sculpt strokes, when the stroke ends, and for programmatic sculpt, carve, undo, and redo. Speak targets world coordinates and queues the spoken request. The desktop builder panel shows the same one-line instruction, and choosing a tool switches to Building.
- Buttons use two columns. Menu items: Building, Playing, Select, Place, Raise/Lower, Lower, Carve, Paint, Water, Speak, previous/next Template, previous/next Paint, Grid Snap, Duplicate, Delete, Undo, Redo, Save, Load, Headlamp, Wireframe, Exit VR, Worlds, Weapons, HUD.
- Keep a quiet eye icon above centre while presenting, moving beside the Y menu when open. Idle, the icon is translucent with a muted stroke, and it becomes crisp when aimed or focused. Toggle the status cards with either controller’s trigger on the icon or Y → HUD. Centre the HUD on the midpoint of both tracking-space eye poses and interpolate their orientations. Use the single camera pose as fallback. At 1.35 m depth put status cards at X ±0.58 m and Y +0.405 m and −0.49 m. Render high-contrast unlit cards with a dark gradient, bright rim, warm and cool highlights and white values independent of exposure, fog and scene depth. Default off and persist the preference locally. Keep game time and weather above, left and right equipment and carried items below, anchored to the corners of the headset view. Preserve the centre of vision. Exclude the panels from wireframe and avoid uploading unchanged textures.
- Let either controller trigger a hand card and choose from the five weapons, Bare hand or seven building tools. Change the targeted hand only. Close on an outside trigger without firing. Route each hand’s trigger and sculpt stick to its equipped tool independently. A shared tool chosen via Y resets hand-specific tool overrides.
- Show tool controls independently of the HUD, hidden while the menu is open. Place shows six rows with design name, department and current selection. Aim with either controller, advance six designs per vertical stick deflection and trigger a row to select. Require return to neutral for another page. Show page numbers and keep the final partial page aligned. Carve shows a ten-stop Smooth to Precise slider with numeric level and radius. Either trigger can pick a stop or drag. Consume the pointing hand’s stick and trigger so UI actions cannot move, fire or edit the world. Keep trigger capture until release even when dragged off the panel.
- Wireframe toggles `Wireframe: Off` and `Wireframe: On` on the VR menu and desktop top bar. When on, terrain, buildings, props, trees and characters render as wireframe with texture maps detached. The VR menu and tool hint stay textured and readable. Newly rebuilt chunks and spawned objects follow the current wireframe state. Turning it off restores the saved materials and maps.
- Every `village-grey` alien uses its own opaque materials. A newly spawned, Mall-cloned or ground-dropped copy holds its exact anchor for 1.4 seconds before running from there. Keep the anchor separate from the live pose. An alien landed on another object stays at the supported pose. The original Christmas Island runner still patrols only while its saved anchor is `(6, 166.4)`.
- Both the village runner and copies choose fresh destinations from their live positions. Score up to 16 directions per leg, favouring forward motion, gentle terrain and distance from the last ten leg starts. Aim 5–9 m ahead with 2–4 m alternatives. Reconsider on arrival, after 0.45 s blocked or after 7 s on a leg. Sample terrain above water along each candidate and check the final step after detours. Keep a 0.32 m shore buffer and allow uphill escape from below it. Curve into turns on open ground, vary pace by up to 11%, slow on steep slopes and advance the running animation by distance travelled. Keep exploration memory client-local and leave the saved anchor unchanged. The old circuit remains for vegetation clearance and fallback positions when no live pose exists.
- Skip occupied goals. Test direct travel first. If blocked, search a corridor with 1.2 m of padding on an eight-connected 0.12 m grid. Expand to the shared 181 × 181 grid for wider detours. Check diagonal clearance along the actual diagonal and shorten routes with clear sight lines. Use rotated, scaled boxes for buildings, stalls and fences and circles for other props, vegetation and live runners. Use a 0.31 m runner radius and 0.025 m planning margin for both waypoint selection and pathfinding. Use ground-level walls and foundations, with separate chalet steps and support posts. Ignore roof overhangs and broken posts. Check each step and replan on obstruction. Separate overlaps caused by moved objects.
- Headlamp toggles `Headlamp: Off` and `Headlamp: On`. When on, a shadowless spotlight and a short fill light follow the headset in VR and the camera on desktop, lighting the ground and objects ahead. The desktop top bar has the same Headlamp toggle.
- Save opens Save now, Slot 1, Slot 2, Slot 3, Back and Exit VR. An empty slot reads `Slot N · Empty`. A used slot is highlighted and reads `Slot N ·` plus the saved date and time. Saving shows `Saved to Slot N` or `Game saved`, plays a short confirmation sound, and refreshes the slot labels immediately. The desktop builder panel uses the same slot labels, highlight and confirmation. Load lists saves newest first. Unsigned Quest sessions and visitors save and load those slots on the device. Loading a slot restores the complete saved world, including intact built-in objects that were destroyed after the save, spawned or removed objects, moved objects, and terrain. Visitor load clears later on-device destruction and edits so a following world sync cannot put those later changes back. Status and error text render in a dedicated banner under the buttons, wrap onto a second line, and never cover the Save or Load help line.
- In the Object Mall, grabbing an original display exhibit clones a fresh copy into the grip or Gravity beam and leaves the original on its stand. Re-grabbing the copy moves that copy. The copy can be carried through the spawn portal.
- Weapons opens Gravity, Pulse, Igniter, Rocket Launcher, Torch, Unequip, Back and Exit VR. Choose Left or Right to replace or clear just that hand and close the menu. Render the selected model along the controller ray. Pulse fires a 65-force blast and Igniter fires 48 heat once per trigger press. Show blue Pulse and orange Igniter beams with bright cores, travelling spiral filaments and endpoint flares fixed to the shot path for 180 ms. Expand a fading impact ring over 280 ms. Hold grip first to use pickup with any shooter. Each app launch or page reload equips Gravity in both hands. Equipment changes last for the current page session.
- Footer lists the live binding summary.

The menu must face the eyes at opening when the rig is far from the origin and rotated, including a test pose such as rig `(-74, 7.8, 32)`, yaw `1.2`.

### Live VR controller rebinding

Actions: `teleport`, `move`, `snap_turn`, `smooth_turn`, `interact_select`, `destroy_impulse`, `toggle_menu`, `fly_up`, `fly_down`, `reset_ground`, `none`.

Default left: trigger and squeeze `interact_select`, X `reset_ground`, Y `toggle_menu`, stick `move`.

Default right: trigger and squeeze `interact_select`, A `teleport`, B `destroy_impulse`, stick `snap_turn`.

Thumbstick presses default to `none`.

Settings defaults and clamps:

| Setting | Default | Clamp |
| --- | --- | --- |
| moveSpeed | 4.2 | 0.5–12 |
| turnSpeed | 1.8 | 0.2–4 |
| snapTurnDegrees | 30 | 10–90 |
| teleportMaxDistance | 52 | 8–60 |
| invertMoveY | false | boolean |
| invertTurnX | false | boolean |

A/B exist only on the right hand. X/Y exist only on the left hand. Thumbsticks accept only move, snap turn, smooth turn, or none.

Persist config in SQLite `world_meta` key `vrControllerConfig` and Postgres `world_blob` id `vr-controllers`.

MCP tools, applied immediately in VR with no reload:

- `get_vr_controller_config`
- `list_vr_controller_actions`
- `set_vr_controller_binding`
- `update_vr_controller_config`
- `reset_vr_controller_config`

Clients learn the new config from `GET /api/vr-controller-config`, the 1-second revision poll (`vrControllerConfig`, `vrControllerUpdatedAt`), WebSocket `hello`, and WebSocket message `vr-controller-config`.

Default right B applies a destructive impulse to the aimed object.

---

## 7. Desktop, mobile, avatar, presence, audio

### Desktop and mobile controls

- WASD moves. Up and down arrows keep the same forward and back walk. Left and right arrows turn yaw at `1.6 * dt` rad/s on desktop and do not strafe. A/D still strafe. Speed `10 * dt` in building or fly, otherwise `6 * dt`.
- Drag to look, including inside enclosed places such as Shelob's Lair. A building-mode select drag moves only a movable selection; fixed landmarks stay put and the drag turns the view. Q/E turn: smooth `1.6 * dt` rad/s, or snap 30 degrees.
- Double-click, or double-tap within 320 ms and 28 px, glides to the ground hit over 300 ms and shows a ground ripple.
- Virtual move ring feeds the same stick used for walking.
- Space / Shift fly vertically in building fly mode.

### Avatar

Third-person local avatar is a realistic clothed person about 1.78 m tall: skin, hair, face, fleece jacket, denim, backpack, hiking boots, idle and walk cycles. Hide the local avatar while presenting XR. Peers use the same character with a per-client accent and a name pill at y = 2.05. Interpolate peer motion over 800 ms and stand them on `groundY`.

### Presence

Each browser keeps a `clientId` in `sessionStorage` key `qxr-client` and a stable `deviceId` in `localStorage` key `qxr-device`. Pose posts include `clientId`, `deviceId`, device label (`Quest 3`, `iPad`, `iPhone`, or `Desktop`), and accent. Presence rows expire after 4 seconds. A new client id on the same device replaces the previous presence. A live VR pose is not overwritten by a building-mode pose from the same device. Revision responses include peers except the caller's own `clientId` and `deviceId`. Status bar shows how many people are here. The local client never draws its own presence.

Watch mode opens with `?watch=1` or the Watch button. It lists live VR players from `GET /api/watch`, follows the chosen headset pose at 25 Hz with smoothing, and stays read-only: no pose posts, no building, no teleport. `?watch=<clientId>` follows that session directly. VR pose posts may arrive every 33 ms and include pitch and the vertical look component so the spectator camera matches the headset.

The VR menu opens only when the left Y button crosses a firm press, on the rising edge, after the button has been released, and not again until the button has been released for 120 ms. Trigger, squeeze, thumbstick, focus and session events do not open it. While the menu is open it may be placed or snapped back in front of the headset. While it is closed, that placement does not show it. Entering VR, a travel error, or a failed edit leaves the menu closed.

Bug reports and `capture_viewpoint` use a mono camera at the headset world pose, rendered offscreen, so a presenting Quest returns a visible screenshot. The headset pose in the report includes the VR rig transform.

The Hobbiton bridge stays at the authored bank seat (`y = 14.2`). Client physics storage cannot move it.

Bench sitters place the pelvis on the seat top, 0.556 m above the bench origin. Thighs rest on the seat and the lower legs hang in front of the front plank.

### Audio

Use one mono crackle.mp3 loop for four independent hearth sources and two quieter handheld sources. Stagger playback offsets and rates, follow world position at 20 Hz, fade distant fires between 15 and 22 m and stop on removal, mute or unequip.

Spatial audio master gain `0.18`. Wind noise lowpassed at 420 Hz. Water bandpassed at 900 Hz near flow. Interaction pings. Listener follows the player. Mute toggles master gain to 0. Unlock audio on VR and MR entry. Preload six mono MP3 effects for Gravity, Pulse, Igniter, launches, rocket impacts and destruction. Spatialize from world coordinates using headset yaw and height, cap playback at 12 simultaneous effects and play break sounds on new support damage or destruction within the same world.

### Playing Mode interactions

Doors, switches, lanterns, and crates respond in Playing Mode. Builder tools stay in Building Mode.

---

## 8. Objects, composites, transporter, physics

### Object Mall and shared designs

- Owner actions **Worlds → Visit Object Mall** and **Y → Worlds → Object Mall** open a saved mall or create one with preset `object-mall`. Preserve existing worlds. Use the saved row's ID and name on open, clear cross-world undo/redo on switch and move the XR rig to the spawn. VR Next World cycles saved IDs in stable order.
- Use a level 5 m terrain base, spawn at (0, 5, 8), and omit procedural vegetation. Build a glass-roofed arcade with instanced framing, luminous inlays, department signs, Street map landmarks and two labelled display bays per row at 9 m intervals. The first row is at Z=15. Use the same layout for signs and initial placements. Keep scenery separate from destructible exhibits. Hide exhibits beyond 52 m.
- Use schema 1. Keep object transforms, health, damage, poses and IDs local to each instance. Add missing templates after starter migrations. On create, open or catalog import, merge missing registered designs and valid composite recipes from other saved worlds up to the existing template limit. Preserve existing IDs on conflict. Hash normalized parts to deduplicate recipes. Store optional validated `AssetTemplate.parts` and render them with the composite builder. Exclude the empty `custom_composite` builder from placement lists. Restock missing exhibit IDs on open except for objects marked away, preserving moved and damaged exhibits.
- Share 49 built-in designs across Plants, Animals, Intelligent Beings, Tools & Lights, Weapons, Buildings, Market, Props and Holly Lane. Include the festive fir, Bramble, Holly, Pip, Rowan, the Grey, the dragon, four market workers, four staffed stalls, five distinct chalets, the hearth, village lamp, vegetation, rowboat, devices on stands and ordinary props. Use independent model transforms. Village patrol, chimney smoke and weather remain location-specific. Keep working hand equipment in Weapons. Add Custom Designs when available.
- Select an exhibit or sign in Building mode, or use the right trigger with Select in VR. Keep the template selected across world switches. Place creates a fresh instance using the selected design. Also expose grouped desktop templates and Y → Worlds → Browse Designs → department with paged items in every world. Reuse the existing builder permissions.

### Templates

Built-in templates, each with LOD tiers, PBR roughness/metalness, and category:

| id | Role |
| --- | --- |
| `pine-tree` | Layered pine, LOD distances 48 / 140 / 420 |
| `oak-tree` | Branching oak, LOD distances 48 / 140 |
| `cabin` | Timber cabin |
| `granite-rock` | Rock |
| `lantern` | Light |
| `dock` | Dock |
| `crate` | Grabbable crate |
| `door` | Interactive door |
| `switch` | Interactive switch |
| `custom_composite` | Multi-part procedural object |

Object meshes choose LOD 0 under 48 m, LOD 1 under 140 m, otherwise LOD 2. Trees use the procedural oak/pine builders at close range.

`register_or_upgrade_template` upgrades a template in place and keeps instance coordinates.

### Custom composites

`custom_composite` parts, 1 to 80:

- shapes: `box`, `sphere`, `cylinder`, `cone`, `torus`, `capsule`, `dodecahedron`, `octahedron`, `plane`
- `pos` components `-40…40`, `rot` within `±4π`, `scale` `0.05…20`
- color `#RRGGBB`
- optional roughness, metalness, emissive, opacity
- optional animation: `bob`, `wing_flap`, `spin`, `sway`, `pulse`, `breathe`

MCP `spawn_composite_object` builds these objects at `x, z`. `spawn_in_front_of_player` uses supplied `parts`, or the built-in dragon recipe when `type` is omitted or `dragon`. Default spawn distance is 5.5 m, clamped to 1–40. The object faces the player unless `facePlayer` is false. A request such as “add a dragon in front of me” places that composite from the live pose.

### Transporter phase-in

When a new object appears after the world is ready, play a 1400 ms transporter materialization:

- additive cyan/gold energy column, color `0x8fe7ff` then `0xf0c27a` after halfway
- 28 orbiting motes
- original materials become transparent, opacity about `0.08`, emissive `#7fe7ff`, then blend back to the saved material state

Do not replay the effect for objects that were already in the scene. Putting an object down with the Gravity Gun, including a tree, rock, or plant promoted from an instance, keeps the object visible with no transporter cylinder around it.

### Unified physics and destruction

#### Rockets and support failure

Rocket Launcher fires one straight rocket per trigger press with an independent 500 ms cooldown per hand. Reuse idle projectiles and allocate on demand without a fixed count or waiting for previous impacts. Move at 32 m/s for up to 3 s. Sweep the travelled segment against object meshes and sample terrain at intervals of at most 12 cm. Render a metal shell, hot engine and flickering tapered exhaust. At first contact, show a flash, expanding shockwave, ten rising smoke puffs and 32 fading sparks locally. Cancel on XR exit or world change. The writer sends the impact point in world coordinates, worldId, direct target and up to 512 procedural instance IDs. The server checks the active world and applies one undoable blast with peak force 82 on direct hits and linear falloff to zero at 4 m for surrounding objects. Use the same radius for visitor damage and the visible shockwave. Include nearby procedural vegetation in destruction, undo and redo.

Cabins, village cottages, market stalls and docks have four corner supports. Store missing corners in the optional schema-1 props.brokenPosts bitmask (bits 0–3 ordered by negative then positive local Z, then negative and positive X within each row). A hit with at least 9 material-adjusted impact energy within 0.38 m of a post breaks it. Rockets test a 3.45 m radius against the post segments. Losing both posts on any edge causes collapse. Two opposite corners can still support the frame. Ordinary HP depletion can also destroy it. Show wall courses, roofing and decking falling toward the failed edge under gravity, with damped bounce and spin. Reuse the shared fragment budget and fade schedule. Restore clears support damage.

Every world object, including composites, cottages, trees, rocks, and Christmas decor, receives a physics body:

- materials: wood, stone, metal, glass, organic, snow
- HP from 1 to 5. Buildings and stalls have 5, stone 4, trees and metal 3, most props and grey aliens 2, glass, snow and small ground details 1. Unpromoted vegetation breaks on one hit. Preserve proportional remaining HP on old saves, rounded up. Keep destroyed objects at zero.
- mass: building 48, tree 28, stone 22, otherwise 8
- flammable if wood or organic
- legacy grabbable flag (ignored for VR pickup) if not a building or tree and mass `<= 24`

Force kinds: `impact`, `punch`, `kick`, `throw`, `blast`, `slash`, `heat`, `crush` and internal Torch actions `torch`, `burnout`.

Client interact forces: Strike 14, Slash 22, Ignite 18, Blast 48.

Outside the fortress damage rules above, ordinary positive weapon hits remove one point. Area blasts remove one per 16 force rounded up, capped by health. Direct rockets and force of at least 140 can destroy a full-strength object. Honour a direct hit on a roaming alien even far from its anchor. Merge local placements before visitor damage and moves. Server destruction chains within 6 m for trees and 3.2 m otherwise.

Before removing the live model, capture the visible meshes and transforms, including animated limbs and individual instances. Separate model parts, partition single shells and large batched meshes by triangle location and preserve surface colours and UVs. Use gravity, spin, friction, bounce and sleep. Fade from 5 to 8 seconds, releasing private materials and generated geometry. Limit the initial break to 32 pieces per model and the scene to 180. Test Pulse, Igniter, desktop strikes and rocket sweeps against visible fragments before targets behind them. Wake sleeping fragments, transfer momentum and spin, split along triangle groups and bisect lone triangles along their longest edge. Limit secondary splitting to five generations and stop splitting below a 5.5 cm half-diagonal. Blasts push nearby debris and split the closest pieces once per impact. Children inherit the original fade deadline. Keep transient fragments client-local. Procedural instances use `veg:kind:x,z` with one decimal place and a destroyed-vegetation set. Respect legacy `veg:x,z` tree exclusions. On first move promote the instance to a world object with that ID and suppress its procedural source. Village lamps, cottages with smoke, fires and the tree use saved positions and destruction state.

Heat can ignite flammable materials. Except on the fortress stone structures, Torch contact removes one HP while reserving at least one HP until burnout or another hit and saves a contact offset and a four-second deadline. Promote procedural instances on ignition. Animate a growing fire at the offset with spatial crackling, outside raycast targets. The active builder client requests burnout at expiry, including overdue burns on reload. The server checks that the object is still burning and the deadline has passed before destroying it. Visitor ignitions and burnout stay local. Repair clears pending fires. Reset Island / `restore_destroyed_objects` restores bodies and cleared vegetation.

Decor marked `props.decor` and destroyed objects are omitted from the solid mesh pass as appropriate, while debris remains visible.

Limits: 4000 objects, 128 templates, 64 water sources, 200 landmarks, 256 terrain chunks, 200 build requests, 30 snapshots, 40 undo steps.

Sculpt radius clamp `0.5…24`, amount `0.05…8`. Default sculpt radius 6. MCP sculpt amount default 1.5. HTTP sculpt amount default 1.4. Paint radius default 5.

Coordinates must be finite and within `±100000`. Object scale max 50. Composite spawn scale clamp `0.1…8`.

---

## 9. Live pose, spawn-in-front, and zero-reload sync

### Unsigned Quest pose

`POST /api/pose` accepts a public Quest browser that has not signed in. If no session cookie exists, create a visitor session and continue. Body max 2048 bytes. Rate limit: one write per 200 ms per session id or client id. Reject non-finite coordinates or any axis with absolute value `>= 100000`.

Stored pose fields: `worldId`, `x`, `y`, `z`, `yaw`, `fx`, `fz`, `mode`, `updatedAt`.

`mode` is `vr` while presenting, otherwise `playing` or `building`.

While presenting, forward is:

```
local = rotate (0, 0, -1) by xrCam.quaternion
world = rotate local by xrRig.quaternion
(fx, fz) = normalize (world.x, world.z)
```

Do not use `camera.getWorldDirection()` for this VR forward vector.

A fresh VR pose (younger than 15 seconds) is kept when a later desktop/`building` pose arrives. Desktop tabs must not overwrite the live headset pose.

Pose is stored under key `active` in SQLite `world_meta.playerPose` or Postgres `player_pose`.

Client posts pose at least every 350 ms, and also sends pose on the WebSocket when connected. If pose returns 401, refresh `/api/session` and retry once.

`get_player_pose` returns `connected: true` when the newest pose is younger than 15 seconds, including an unsigned Quest VR pose. `spawn_in_front_of_player` uses that pose, default distance 5.5 m, clamp 1–40, along `(fx, fz)`. If nobody is connected, fall back to the spawn landmark.

### Live world sync

The client polls every 1000 ms:

1. `GET /api/world/revision?clientId=...`
2. If that fails, `GET /api/revision?clientId=...`
3. If revision, `updatedAt`, or `activeWorldId` changed, `GET /api/world` and hot-apply the state.

Revision JSON includes `revision`, `updatedAt`, `objectCount`, `activeWorldId`, `peers`, `vrControllerUpdatedAt`, `vrControllerConfig`, and `bugReport` when that client must answer a pending bug report.

These responses, `/api/world`, and `index.html` use `Cache-Control: no-store, no-cache, must-revalidate`. Quest Browser refresh must load the latest build. A 404 on the revision route is a release blocker: spawned objects would not appear until reload.

Hot sync adds and removes objects by id and updates moved objects without resetting player position or the XR session. New objects play the transporter effect. If the active world id changes, rebuild the scene.

WebSocket `/ws` remains the fast path when the host supports it. Message types: `hello`, `world`, `presence`, `pose`, `teleport`, `capture`, `capture-result`, `bug-report-request`, `vr-controller-config`. Max payload 8192. At most 30 messages per second per client. If the socket drops, status shows Polling and reconnect backs off from 1 s to 8 s. Polling continues even while the socket is up.

Warm serverless instances must refresh world state when the stored revision or blob timestamp changed, so an MCP spawn on another instance becomes visible on the next poll.

---

## 10. MCP server

Transport: Streamable HTTP at `/mcp` and `/api/mcp`.

- `POST` JSON-RPC: `initialize`, `tools/list`, `tools/call`, `ping`
- Notifications return 202
- Protocol versions: `2025-03-26`, `2025-06-18`, `2025-11-25`. Default `2025-03-26`
- `GET` may open an SSE stream
- Auth: `Authorization: Bearer <MCP_BEARER_TOKEN>`, compared with `timingSafeEqual`
- Missing configured token: 503. Wrong or missing bearer: 401
- After a successful mutating tool call, persist and broadcast

If a tool call includes `worldId`, open that world first, except for `open_world` and `delete_world`.

There is no `/api/mcp-token` route. The MCP panel shows the `/mcp` URL and explains that the bearer token is configured as an app secret. It never displays the token.

### Tool inventory

**Meta**

- `get_version` — name, version, schemaVersion, revision

**World management**

- `list_worlds`
- `create_world` — required `name`; optional `preset`, default `starter-island`
- `open_world` — required `worldId`
- `close_world`
- `delete_world`

**Player pose and live spawn**

- `get_player_pose`
- `spawn_in_front_of_player` — optional name, distance, facePlayer, yOffset, scale, type, parts
- `spawn_composite_object` — required `x`, `z`, `parts`

**Objects**

- `list_objects` — optional `templateId`
- `add_object` — required `templateId`, `position`
- `update_object` — required `id`, `patch`
- `move_object` — required `id`, `position`
- `delete_object` — required `id`
- `list_world_objects`, `update_world_object`, `remove_world_object` — legacy aliases over the same object store
- `list_asset_templates`
- `register_or_upgrade_template` — required `template`
- `get_world_state` — full state plus water paths

**Terrain and water**

- `sculpt_terrain` — required `x`, `z`, `mode` (`raise` | `lower` | `smooth`)
- `paint_terrain` — required `x`, `z`, `paint`
- `set_biome_rules`
- `add_water_source` — required `x`, `z`; flow default 1

**Sky and weather**

- `get_atmosphere`
- `set_atmosphere` — `timeOfDay` 0–24 and/or weather
- `set_environment` — time, sun elevation, weather, sky preset

**Landmarks and teleport**

- `list_landmarks`
- `add_landmark` — required `name`, `position`
- `teleport_user` — `position` or `landmarkId`
- `list_teleport_destinations` — named places for the active world, including landmarks
- `teleport_player` — required `destinationId`; arrives on safe dry ground

Register each new significant area as a landmark so Teleport stays current. On Middle-earth, Teleport lists Bag End, Hobbiton Stone Bridge, Hobbiton Watermill and The Green Dragon, and omits Bagshot Row 1–12. The twelve hobbit-holes stay in the world. Desktop and VR sort that list alphabetically and ignore a leading "The", so The Green Dragon sorts under G.

**Build requests**

- `get_pending_build_requests`
- `resolve_build_request` — required `id`, `resolution`; status `resolved` or `rejected`

**Physics**

- `apply_physical_force` — required `objectId`, `force`, `kind`
- `restore_destroyed_objects`

**Snapshots and history**

- `create_snapshot` — required `name`
- `list_snapshots`
- `restore_snapshot` — required `id`
- `undo`
- `redo`

**VR controllers**

- `get_vr_controller_config`
- `list_vr_controller_actions`
- `set_vr_controller_binding` — required `hand`, `input`, `action`
- `update_vr_controller_config`
- `reset_vr_controller_config`

**Inspect**

- `capture_viewpoint` — required `position`; optional lookAt, yaw, pitch, requestRender

**Bug reports**

- `report_bug` — optional `description` and `sessionId`. Asks the newest live session, or the named session, for a snapshot and waits up to 10 seconds. The session may be an unsigned Quest browser that is posting pose. The result includes world, position, yaw, pitch, nearest landmark and distance, time and weather, device and mode, VR headset and controller poses when presenting, FPS, frame time, draw calls, triangles, version, commit, open UI, nearby objects and NPCs within 50 m, the last 20 console errors and warnings, session id, timestamp, and a JPEG screenshot about 1280 px wide as MCP image content. The report is saved. If no live session is connected, the tool returns `No live session is connected`.
- `list_bug_reports` — saved report summaries, newest first, without screenshots
- `get_bug_report` — required `id`. Returns the saved report and its screenshot when one was captured.

The live tool list is exactly these 48 names.

---

## 11. HTTP API

JSON API responses send `Cache-Control: no-store, no-cache, must-revalidate`. POST bodies read through the shared body reader are capped at 2,000,000 bytes, except pose at 2048 bytes.

| Method | Path | Who | Behavior |
| --- | --- | --- | --- |
| GET | `/api/health` | public | `{ ok, version }` or 503 with phase |
| GET | `/api/version` | public | version, schemaVersion, revision, commit, persistError |
| GET | `/api/world` | public | world state; visitors omit build requests |
| GET | `/api/world/revision`, `/api/world/sync`, `/api/revision` | public | revision poll payload |
| GET | `/api/presence` | public | peers |
| GET | `/api/watch` | public | live VR players and, with `session`, that player's headset pose |
| GET | `/api/session` | public | sets `qxr_session`; optional `invite` |
| POST | `/api/pose` | public, including unsigned Quest | live pose and presence; response may include a pending `bugReport` request |
| POST | `/api/bug-report` | live session | client snapshot for the pending bug-report request |
| GET | `/api/prefs` | public | camera rig for the current identity or `local` |
| POST | `/api/prefs` | writer | save camera rig |
| GET | `/api/mcp-info` | public | endpoint, transport, auth mode, tool names |
| GET | `/api/release-notes` | public | markdown |
| GET | `/api/vr-controller-config` | public | current VR config |
| GET | `/api/worlds` | writer | catalog |
| GET | `/api/worlds/preview` | writer | saved world preview state |
| GET | `/api/worlds/:id/updates` | public | incremental revision |
| GET | `/api/snapshots` | signed-in | snapshot list |
| POST | `/api/objects`, `/update`, `/move`, `/delete` | writer | object edits |
| POST | `/api/environment` | writer | environment |
| POST | `/api/terrain/sculpt`, `/api/terrain/paint`, `/api/water` | writer | terrain |
| POST | `/api/build-requests` | writer | point-and-speak, text max 500 |
| POST | `/api/snapshots`, `/api/snapshots/restore` | writer | snapshots |
| POST | `/api/undo`, `/api/redo` | writer | history |
| POST | `/api/landmarks` | writer | landmarks |
| POST | `/api/physics/force`, `/api/physics/explode`, `/api/physics/restore` | writer | physics |
| GET | `/api/play/preset?destination=…` | public | Generated Starter Island, Object Mall or installed Middle-earth, independent of saved worlds |
| GET | `/api/play/preset?destination=…&saved=1` | owner | Saved portal destination without build requests, or the generated preset on first visit |
| POST | `/api/worlds/travel` | owner | Open or create Starter Island or Object Mall using `from`, `destination` and optional `carry` entries with ID, offset and quaternion |
| POST | `/api/worlds/thumbnail` | writer | thumbnail |
| POST | `/api/worlds`, `/open`, `/close`, `/rename`, `/duplicate`, `/delete` | owner | library |
| GET/POST/DELETE | `/api/invites` | owner | mint, list, revoke |
| GET/DELETE | `/api/grants` | owner | list or revoke a role grant |
| POST/GET | `/mcp`, `/api/mcp` | bearer | MCP |

Writer means a verified identity whose session role is `builder` or `cobuilder`, or a valid MCP bearer. Visitors are read-only for world mutation.

Owner means verified identity, `OWNER_SUB` match on a published app, and a builder session. The MCP bearer may also perform owner server actions. Local unpublished development treats simulated `user:dev` as owner.

### Sessions and invites

Cookie `qxr_session`: base64url JSON plus HMAC-SHA256, `HttpOnly; SameSite=Lax; Path=/`, plus `Secure` when published. TTL 12 hours. In-memory session cap 200.

Published cookie secret: 32 random bytes stored in `world_blob` id `cookie`. Local unpublished secret may be a development fallback. Do not reuse `MCP_BEARER_TOKEN` as the cookie secret.

Roles: `builder`, `cobuilder`, `visitor`.

Invite tokens look like `invite_` plus 16 random bytes of hex. Lifetime 7 days. `maxUses` 25.

`GET /api/session?invite=`:

1. Read identity.
2. Only a verified identity, or the local simulated development viewer, may redeem.
3. Peek the invite without incrementing uses.
4. Resolve and assign the role, then create the session.
5. Increment the invite use count only after that assignment succeeds.
6. An unsigned caller receives a visitor session and does not consume the invite.

Owner share links can mint visitor or cobuilder invites. A random first visitor never becomes owner.

---

## 12. Persistence

`schemaVersion` is 1. Object coordinates are world-space and durable.

### SQLite tables

`world_meta`, `asset_templates`, `world_objects`, `landmarks`, `water_sources`, `terrain_chunks`, `snapshots`, `undo_log`, `redo_log`, `build_requests`, `user_prefs`, `saved_worlds`.

### Postgres

`migrations/001_init.sql` creates the core world tables. Runtime also ensures:

- `world_blob` ids: `main`, `access`, `catalog`, `cookie`, `vr-controllers`
- `player_pose`
- `player_presence`

Published hosting must use Postgres. The app filesystem is ephemeral.

The v0.5.50 upgrade marks the original Starter Island save with optional schema-1 `christmasRepair50`. On first migration or catalog import, repair damage inside the Christmas Island terrain mask even when another world is active. Restore maximum health, clear burning, torch timers, lean and broken posts, and remove destroyed vegetation IDs within the mask. Retain positions, rotations, portal transfers, other islands and other saves. Apply the same one-time cleanup to visitor damage in session storage, using moved positions when present. Subsequent damage must survive reload.

Hydrate order: restore `main`, then `access`, then `catalog`. If catalog import fails, synthesize a catalog from `main` or `starter-island`. If hydrate cannot restore a world, migrate a fresh starter island and persist it. Then repair the starter island preset, Christmas decor, physics props, and VR config.

Before world reads and MCP calls, refresh from storage when another instance saved a newer revision.

Undo stores full state JSON, max 40. Redo clears on a new mutation. Snapshot restore records undo and bumps revision.

Text fields strip control characters and `<>`.

Postgres TLS for non-local hosts uses `rejectUnauthorized: true`.

---

## 13. Performance

Quest 3 presentation settings:

| Setting | VR | Desktop |
| --- | --- | --- |
| pixel ratio | 1 | `min(devicePixelRatio, 1.75)`, mobile cap 1.25 |
| foveation | 1 | n/a |
| framebuffer scale | 0.85 | n/a |
| shadow map | 1024 | 2048 |
| shadow span | 32 | 65 |
| shadow type | PCF | PCF |

Camera FOV is 68. Procedural worlds use near 0.12 and far 1200. Middle-earth uses near 0.25 and far 1.65 times the island width.

Refresh environment lighting and palette every 200 ms or on lightning changes. Update sky motion each frame. Foliage does not cast shadows while presenting. Terrain, particles, clouds, decor, and debris do not cast shadows.

Keep the VR frame loop allocation-light. Reuse scratch vectors. Sleep settled debris.

---

## 14. Security invariants

These are product requirements:

- `MCP_BEARER_TOKEN` is read only from the environment and compared in constant time. It is absent from HTML, client JS, `/api/mcp-info`, `/api/health`, `/api/version`, `/api/session`, and release notes. `/api/mcp-token` does not exist.
- World writes require a writer session or the MCP bearer.
- Library create/open/close/rename/duplicate/delete, invite minting, and grant changes are owner-only.
- Co-builders cannot mint invites, delete worlds, or call owner library actions.
- Invite consumption happens only after verified identity and successful role assignment.
- Unsigned Quest pose reporting stays enabled, rate-limited, size-limited, and unable to let a desktop pose replace a fresh VR pose.
- Sculpt, paint, coordinates, template ids, and labels are validated and clamped.
- Session cookies are HttpOnly and signed with a secret that is not the MCP token.
- Published database connections verify TLS certificates.

---

## 15. Tests the rebuild must keep green

Run `npx tsc --noEmit -p tsconfig.json`, `npm test`, and `npm run build`.

Required coverage:

- Owner cannot be claimed by a random visitor. MCP rejects missing or wrong bearer tokens. Public responses never contain the bearer token.
- Unsigned invite visits do not increment uses. A verified redeem grants the role and increments once.
- Unsigned VR pose is accepted. A fresh VR pose survives a later desktop pose. `get_player_pose` reports connected.
- `/api/world/revision` and `/api/revision` return 200 with no-store cache headers.
- Starter world id stays `starter-island` across reopen. Objects survive SQLite restart.
- Hydrate accepts legacy catalogs and empty stores. `/api/health` reports the current version.
- VR helpers: `local-floor` rig height, stick direction, snap turn, teleport arc grows with upward pitch, menu faces the eyes when the rig is far from the origin, headset forward ignores a detached camera world matrix.
- VR controller MCP rebinding persists and is visible on the revision poll.
- Atmosphere day length and weather tools. Physics force, chain destruction, and restore.
- Production build serves hashed `/assets/` and does not serve the Vite client.
- Presence lists other clients and hides the caller.

---

## 16. Acceptance criteria

The rebuild is complete only when all of the following are true:

1. On the shipped map, first load shows Shire Lane, the Party Tree and Bag End in first person, Building Mode, with the jump map closed. Without the map assets verify third-person Starter Island startup with the map expanded.
2. The saved default world id remains `starter-island` after process restart.
3. The player and Quest headset stand on terrain at spawn and after teleport.
4. A 24-hour cycle lasts 48 real minutes, starts at a random time and weather, and shows London, Ontario sun and moon for the current date, with dark starry nights. Verify on Middle-earth and Starter Island that both bodies light the scene when visible together, shadows point away from the brighter body at valley and mountain elevations, changing time repositions both discs immediately, thicker clouds obscure them, and walking does not shift their apparent directions.
5. Quest controllers appear as controller models, with no covering boxes.
6. Left stick walks in the pushed direction relative to gaze. Right stick snap-turns. Hold right A to aim a farther arc by tilting up; release to land on the ground.
7. Left Y opens a stationary scene-parented menu three metres ahead, facing the eyes at opening, showing the live version and selectable with the right laser and trigger, including Exit VR. Check visitor equipment and Grid Snap, denied visitor Undo with visible feedback, and builder Place on terrain after closing the menu.
8. MCP VR rebinding changes controls in the headset without reload.
9. An unsigned Quest browser pose makes `get_player_pose` return `connected: true` with world position and forward. Spawn-in-front uses that pose.
10. An MCP spawn appears in the open VR session within about one second, with the transporter effect, no reload, and no XR session reset.
11. `/api/world/revision` returns 200 and `Cache-Control: no-store`.
12. Verify each elf animates a distinct task, responds to the front of a rotated booth and follows it when moved. Verify the four stalls survive save migration, moves, structural damage and restoration. Check that footprints alternate, fade and skip teleports. Test rocket contact, blast falloff, vegetation undo/redo, saved corner damage and collapse of a rotated cottage. Verify both hands start with Gravity after a reload, pick up a target at 27 m and stack it on a second prop. Test a release inside a solid and a fast throw at a thin wall. Destroy a visitor-placed alien in two Pulse hits, check that its own parts tumble and verify cleanup within ten seconds. Check event-only taps, analog pickup, one activation per combined trigger press, one rocket, kick and drum cycle per accepted trigger press, overlapping flights and the 500 ms cooldown, independent mechanical animations, claw alignment, independent hand vibration, steady aim and recoil recovery at 72 and 90 Hz, visible beams, visitor moves and damage after reload, wrist-only throws without a selection box, spatial device and destruction audio, mute, simultaneous independent controller assignments, two-handed rotation from either side, visible tendrils, gentle falls, saved landing position and rotation after reload, one-foot lift at the original reach, damage-free drops and throws, skidding and tumbling and menu selection without firing. Built-in and composite objects are detailed and can be damaged, burned, grabbed, destroyed into debris, and restored.
13. Visit Christmas Café Island through both menus. Check the village and complete shoreline from the main island and the original Christmas Island in clear weather. Approach and retreat without abrupt changes to the skyline. Inspect trunk joints and snow-covered branches from below for gaps. Verify the entrance faces the café, the snowy route stays dry, the older island remains separate, all nine designs appear in the mall and edits survive revisits. Check the preview from both sides, head parallax, XR framebuffer restoration on failure and preview disposal. Verify owner-only saved preview access and the one-time village repair with the mall active. Travel both ways by portal and via both menus. Test carrying one and two objects, release during loading, rejection of a bad second grip, preserved health and pose, and no duplicate displays after reload. Check room-scale arrival, no automatic return, no duplicate worlds, clear approaches, preserved placements and successful visitor travel without changing shared saves. Verify that live polling cannot reset solo travel and that reload rejoins the live session. Verify all departments, saved custom designs, owner-only mall creation, VR browsing and repeated placement across presets. Damage a display, then verify its original and new copies stay intact after a catalog reload. World Manager can create, open, close, rename, duplicate, and delete worlds, with thumbnails and a 3D preview.
14. The MCP bearer token never appears in the browser.
15. Invite uses increase only after a signed-in visitor receives the invited role.
16. Verify in seeded simulations that both the village runner and new copies explore beyond 20 m without crossing water or colliding. Verify that the original runner covers all four sides of the village, stays put after builder relocation and survives save migration. Place an alien at fractional coordinates, check its initial pose, then block its route and verify a detour. Check that the runner takes a 0.9 m angled lane between chalet foundations without contact and goes around a 0.5 m gap. Check clear-night meteors, the Milky Way and the ocean at sunset and after dark. Approach, move, mute and destroy a fire pit. Equip Torch in either and both hands at night, rotate the wrists, check illumination and confirm the light and sound disappear on unequip.
17. Verify Torch strokes with either hand, contact at short range and under an overhang, retraction, idle safety, continued burning after release and cancellation on restoration. Check the live menu header after changing islands, time and weather. Confirm buttons, including Exit VR, still align with their hit regions.
18. Check the two sky controls on desktop and in every VR menu page. Verify that the selected value changes, the other continues normally, and rain produces occasional blue-white lightning that stops when the weather clears.
19. Check repeated debris impacts and rocket occlusion, four-metre splash cutoff, stereo HUD centring, day and night readability, permanent icon persistence, independent hand equipment with either pointing controller, six-item paging and partial last pages, all ten slider stops, trigger capture outside the panels and precise cuts across saved chunk boundaries.
20. With clear weather at noon and at night, check the broad charcoal bank and local underside glow from Minas Tirith, the Dead Marshes and an elevated, unobstructed position in Rohan. Repeat at 900 m above sea level in the Dead Marshes. Check for a continuous low band with a mostly level skyline across both ranges, shallow horizontal rolls, a neutral charcoal underside outside the caldera glow, visible branching bolts against textured cloud with no flat patches at peak flash near Mount Doom and a dark, textured ceiling over Gorgoroth between and around flashes. Fly above 3,600 m to confirm the interior obscures lakes and terrain. Cross the western ridge into Gorgoroth and fly to Nurnen. Verify local dimming, flashes, delayed thunder, mute, stereo alignment across origin shifts and restoration of ordinary lighting on exit. Check the Shire and Starter Island for unaffected overhead skies. At the Mount Doom summit rim and from a distant slope, verify thin cores, soft halos, fading forks, occasional cloud branches and three quick restrikes. Test seeded shape and timing, buffer reuse, coverage and per-eye geometry limits in Vitest.
21. At Helm’s Deep, walk from both arrivals, verify the deck against ray hits and stay below the wall in the stream. Check damage away from the anchor, missing supports across LOD changes and removal of destroyed decks. Check the Dike against walking height at the crest, both clear crossings and loss of support on destruction. Check the western wall foundation and parapet against the cliff. Check the shaded rock arch and faceted crystal clusters, the clear cave throat and open causeway spans, the gate light positions after origin shifts, and daytime and distant torch culling. From an unobstructed view at 3 km confirm the wall, ramp and tower silhouette. Verify a clear console at 22:00 in both the gorge and the Shire. Enforce `HELMS_DEEP_BUDGET` across all five intact models at each tier, including flames and standards where visible. Each intact far model should cost at most two draws and fewer than 1,000 triangles.

22. Typecheck, tests, and production build pass.

---

### Mordor orcs

Define 12 deterministic profiles in `src/shared/mordorOrcs.ts`. Keep the roster order stable. Require unique IDs, names, seeds and appearances across four kinds, seven roles and seven weapon types. Each band of four shares one camp. Seed the first band and migration marker from the shared camp at (4656, 4092) on the southeast apron of Mount Doom, 1,377 m from the summit in plan view. Keep saved objects in place when the marker exists. On the shipped Middle-earth map, blend the bilinear height 82% toward 342.38 m within 23 m of the first camp. Reduce this weight to zero with smoothstep between 23 and 48 m before applying saved sculpt edits. Keep the first camp closest to Mount Doom and below 400 m. Check all three 30 m squares for dry walkable terrain at 0.5 m intervals. Require mean slope below 3° and maximum below 6° across the first square. Route the first day patrol west to (4596, 4094) and continue at night to (4541, 4094). Check the camps against the Middle-earth heightmap. Require 24 m of clearance inside the ground rim, exclude the 330 m radius around Mount Doom and the Sea of Nurnen, and reject nonpositive heights or grades above 0.58 using 3 m samples on both sides of each axis.

Build each +Z-facing orc with `createOrcRig` using the shared resident surface builder, a 21-bone skeleton including the jaw, and one indexed skin per tier. Share the procedural PBR atlas across rigs. Use desaturated grey, green, chalk and blue skin with pores, creases and scars. Sculpt shadowed eyes, broad nostrils, ridged scalps, pointed ears and projecting lower tusks that remain visible with the jaw shut. Carry the head forward over rolled shoulders and give the bowed stance long arms and separate clawed fingers. Vary locks, topknots, jagged overlapping plates, rivets and weathered horn ridges by profile. Include weapons and shields in the skin. Test for 3,000–5,000, 800–1,200 and 180–300 triangles respectively, with template distances of 18, 50 and 140 m. Check blink, jaw movement, normalized weights and a hidden-by-default nameplate visible only on the near tier within 7 m.

Implement `OrcAnimator` in `src/client/mordorOrcAnim.ts`. Keep root motion with the caller. Advance walk, march and haul by distance divided by 0.52, 0.60 and 0.36 standing heights respectively. Blend upper-body rotations, pelvis translation and foot targets from the displayed pose over 0.3 seconds with smoothstep. Solve the legs after blending, allowing downhill reach and aligning boots and anvil with the ground normal in rig space. At full detail sample heel, centre and toe heights to handle terrain changes within a stride. Sample every frame, at 18 Hz and at 8 Hz by tier while integrating time and distance every frame. Clamp combined head and neck yaw to 55 degrees and pitch to 25 degrees in either direction. Support world or local gaze, seeded blinks, finger flex and jaw motion.

Verify finite poses for all 12 clips, planted stance during steady travel, interrupted fades, gaze limits, blinking, tool contact and sample rates. Attach the sharpening stone to the left hand, the pack to the chest and the anvil to the rig root. Share the body material and dispose the job meshes with the animator. For a paired shove face the roots toward each other, pass matching normalized `shoveProgress` and assign `shoveRole` of `push` and `recoil`. Check that the partner steps back and recovers. Drive `stumbleProgress` from 0 to 1 or let recovery run for three seconds.

Run `seedMiddleEarth` for server creation, migration, restore and local loading. Keep the Shire migration independent. Install the `mordor-orc` template and 12 grounded schema 1 objects named by profile with IDs `mordor-orc-0` through `mordor-orc-11` and props `starter`, `orcIndex` and `orcSeed`. Also seed posted orcs `field-orc-0` onward at Isengard, Helm's Deep, the Fangorn edge, Cirith Ungol, Minas Morgul, east Osgiliath, the Black Gate, Barad-dûr and the Pelennor. Skip existing and transferred IDs. Stage the additions within the 128-template, 4,000-object and 200-landmark caps. Preserve the `mordor-orcs` marker after deletions. Exclude the template from shared designs, generic meshes and placement shelves. Omit the marker and residents from Teleport. Add the **Orc Camp** landmark at the main Mordor camp and keep Teleport alphabetical. Draw at most the nearest 12 orc bodies in one eye.

Simulate the three bands locally within 160 m. Use the sun altitude below zero for night marches, with shorter daytime patrols for scouts and Uruks. Keep other daytime residents at their jobs. Check each step and carried segment against edited terrain, water and the Mordor boundary. Follow surveyed waypoints and skirt obstacles. On a night march, wait when an active, unheld bandmate on the same leg is more than 22 m behind in horizontal separation. Return from the southern outposts when the saddle is impassable. Test separation, paired shoves, the marching drum, head tracking inside 12 m, snarling and labels inside 7 m and retreat inside 4 m. Never attack. Use live positions for desktop and XR bumps, grabs and blasts. Verify full health, no burning or debris, gentle knockback and three-second recovery.

Cull outside both eye frusta or at 140 m. Allocate near skins first by distance, reducing the farthest near skins to medium if needed. Measure at most 45,000 triangles and 30 submissions per view including props and labels. Run `tests/mordorOrcLife.test.ts` for migration, force handling, terrain detours, day and night activity, LOD and the combined view.

In `tests/mordorOrcs.test.ts`, follow each band for ten minutes by day and ten minutes by night at 0.1 s intervals on the actual heightmap. Verify safe footing, hydrology clearance and terrain height at every step. Also sample full-detail skinned soles and visible job props by day and night. Require a supporting boot within 2 cm of terrain, an anvil base within 1 cm and carried props above ground. Day workers stay within 8 m of camp while patrols travel over 50 m. At night require all four members within 30 m of one another and excursions beyond 100, 500 and 350 m for the three bands respectively. Reopen an upgraded save to verify one roster and unchanged Shire residents and Starter Island content.

Measure visible orc geometry with `measureView` and enforce both limits in `MORDOR_ORC_BUDGET`. The orc reference views use a 90° square camera. At 15 m from the first camp the four orcs use 17,772 triangles and 6 draw calls. At 25 m from the second band after 40 s of marching they use 4,580 triangles and 5 calls.

## 17. Out of scope for this specification file

This file is the rebuild prompt for the product as of `0.6.43`. It does not change the running app by itself. Future product builds still follow the versioning rule in `AGENTS.md`.
