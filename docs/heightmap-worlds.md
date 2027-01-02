# Middle-earth heightmap contract

Place the seven files below directly in `public/worlds/middle-earth/` before starting the server and before building the client. Keep the same bake in the server's working directory and the hosted static files at `/worlds/middle-earth/`. Restart the server and reload clients together after replacing files. Track all seven final files in Git with the app. A normal `git add public/worlds/middle-earth/` includes them. Vite copies them into `dist/worlds/middle-earth/` for publication. The engine does not need the source rasters, `heightmap.bin` or optional `biome_map.png`. Use assets you have permission to distribute. Retain source attribution in metadata.

**Worlds → Visit Middle-earth** selects the preset. Register every new significant area as a landmark. The Teleport menu and `list_teleport_destinations` read that landmark list, so a new destination appears automatically. The internal `mordor-orcs` migration marker is excluded. **Y → Worlds → Middle-earth** does the same in VR. The client loads it on demand. An unavailable bundle reports a travel error. Starter Island runs without these files. The server reads the grid and geographic JSON at startup so authoring, smoothing, object support and MCP use the same metre scale. The server and browser each keep one decoded grid. Saved schema 1 worlds record the preset, landmarks, placements and sparse terrain edits, with no baked bytes. Keep the base elevation and coordinate system stable across upgrades.

## metadata.json

```json
{
  "width": 2048,
  "height": 2048,
  "worldSizeMeters": 6144,
  "seaLevelMeters": 0,
  "minElevationMeters": -60,
  "maxElevationMeters": 920,
  "seed": 75
}
```

The PNG header supplies the sample counts. Declared dimensions must agree. The loader also accepts `sizeMeters`, `seaLevel`, `minElevation` and `maxElevation`. Missing scale values default to the example. Additional fields such as provenance, validation and seed are informational.

## Raster formats

- `heightmap_16bit.png` is non-interlaced grayscale, color type 0, 16 bits, at most 16,777,216 samples. Concatenate IDAT payloads and inflate zlib. Unfilter each scanline byte modulo 256 with a two-byte left stride. Filters 0 through 4 are None, Sub, Up, floor Average and Paeth. Missing neighbours are zero. Read each reconstructed pair as a big-endian unsigned integer. Y in metres is `min + code * (max - min) / 65535`. No canvas conversion or gamma correction.
- X increases east, Y up and Z south. North is row zero. For size S, column i and row j map to `x=S*(i/(width-1)-0.5)` and `z=S*(j/(height-1)-0.5)`. Bilinear queries read the surrounding four samples, including at the last row and column. Outside the square the bed is at the minimum elevation. Add world-space sculpt deltas after interpolation.
- Use matching north-first textures with `flipY=false`. Sample at `((i+0.5)/width,(j+0.5)/height)`. `albedo_map.webp` contains sRGB diffuse colour without lighting. `normal_map.webp` is linear OpenGL RGB ordered east, north, up. Remap channels with `2*c-1` and use world direction `normalize(vec3(r,b,-g))`. `ao_map.png` is linear grayscale visibility with white open. The shader uses its red channel. Optional linear biome RGBA weights represent vegetation, rock, snow and ash/sand. The client skips this texture to save memory.

## hydrology.json

```json
{
  "rivers": [
    {
      "id": 1,
      "name": "West Fork",
      "points": [[10, 16, -20, 3], [12, 14, -8, 4], [14, 12, 0, 5]],
      "downstream": -2,
      "sourceLake": null
    }
  ],
  "lakes": [
    {
      "id": 2,
      "name": "Upper Lake",
      "y": 12,
      "rings": [
        [[0,0],[40,0],[40,35],[0,35],[0,0]],
        [[10,10],[10,18],[18,18],[18,10],[10,10]]
      ],
      "terminal": true
    }
  ]
}
```

Each upstream-to-downstream point gives X, water Y, Z and full width in metres. Supply positive widths and distinct adjacent centres. Objects with `x`, `y`, `z`, `width` also work. The loader accepts `streams` and `polyline` aliases. Lake rings contain X/Z coordinates, exterior first and optional holes after it. A single `polygon` or `outline` and `elevation` or `elevationMeters` also work. Bake the channels and basins into the grid below the supplied water heights. Connectivity fields are informational. Rendering uses one indexed batch. A 32 m spatial index selects the local triangles for barycentric water levels. Water surfaces remain fixed when sculpting. Raised ground can cover them.

## landmarks.json

```json
[
  {
    "id": "spawn",
    "name": "Rohan",
    "position": [-43.521, 64.95, 637.811],
    "cameraPosition": [201.479, 219.95, 927.811],
    "lookAt": [-43.521, 64.95, 637.811]
  },
  {
    "id": "peak",
    "name": "Caradhras",
    "position": [-250.622, 920, 34.517],
    "cameraPosition": [-5.622, 1075, 324.517],
    "lookAt": [-250.622, 920, 34.517]
  }
]
```

An array or a `landmarks` or `viewpoints` wrapper is accepted. Each position is XYZ in metres as an array or object. The loader also accepts `worldPosition`, `suggestedCameraPosition` and `target`. Suggested camera fields are optional metadata. The headset remains player-controlled. Missing IDs use the array index. On the shipped Shire bake the loader sets spawn on Shire Lane and updates The Shire camera and look target. On other maps without a spawn ID the loader adds an arrival on a level overlook selected from the grid 680–1,300 m from Caradhras when available, otherwise the first dry landmark or the centre. This fallback turns the grounded player toward Caradhras when available.

## Shire runtime layer

On the shipped bake, the landmark named The Shire within one metre of (−6253, −2215) enables a local elevation blend in `HeightGrid.elevation`. Both processes apply it after bilinear interpolation and before sculpt deltas. The seven files stay unchanged. The loader appends one 14.2 m millpond polygon to the five baked lakes. Its submerged margins extend under dry ground to hide triangulation edges. The client shades the roads in world space. Keep bank profiles, water coverage, bridge support and site coordinates synchronized in `src/shared/shire.ts`.

The lane arrival uses (−6249, −2241) and samples the current terrain including saved edits. The camera sits 1.62 m above the lane and looks uphill between Bag End and the Party Tree. Use independent `shire-field`, `shire-gardens`, `shire-hobbits` and `shire-gandalf` markers to preserve deletions across upgrades. Within 120 m, residents follow lane splines checked against edited terrain and millpond clearance. They cross on the intact bridge deck or walk around the west bank. The client moves unsafe arrivals to dry footing without changing saved anchors. The 72 m physics focus is independent of the rendering cutoffs.

## Helm’s Deep runtime layer

On the same shipped map, `helmsDeepHeight` grades the gorge around (−1381, 2345) before sculpt deltas. Keep the river samples synchronized with the baked hydrology. Cut the stream last through the Dike gap and culvert. Lower the terrain up to 11 m below the causeway between its landings and cut a 1.15 m ditch north of the Dike banks, leaving the road and stream open. Use `dikeSurface` for both bank geometry and walking support. Taper the earthworks into the graded surface and vary the stream banks outside the culvert. Vary the cliff height behind the cave recess and use rock supports at its lip. In the gorge, reduce baked cliff occlusion and use the sloping river triangles for reflections. Keep the original hydrology geometry and buoyancy samples. The bridge support path supplies the raised ramp, stairs and wall walk for intact structures. Check both Teleport arrivals on the graded surface.

## Isengard runtime layer

On the shipped map, apply `isengardHeight` around (−810, 990) before saved edits. Keep the ring footing level through 100 m and fade the grading back to the valley by 170 m. The south road descends to 44 m at local Z 150. Keep each pit floor at full depth through 44% of its radius and blend up to grade at 96%. Reuse the pit centres and radii for terrain shading and the graded surface for ladder placement. Fade the dirt shoulders into grass. Vary ash patches with terrain noise and confine wheel tracks to the road. These effects leave ground heights unchanged. Keep both arrivals between the pits on the south avenue. The wall walk uses separate height support so walkers can pass beneath it.

## Barad-dûr runtime layer (v0.6.20)

On the Middle-earth bake, apply `baradDurHeight` before saved edits. Hold the ground at 27 m within 116 m of (5380, 1420) and blend back to the sampled terrain by 170 m. The southwest approach uses a separate 0.18 m paved deck through the arch. The outer circuit uses terrain support. Fade the local ash tint between radii 140 and 360 m before applying painted edits. Barad-dûr and Eye of Sauron face the tower from 110 m and 320 m along the southwest approach. The second arrival uses the ungraded bake. Compute the 32-second scanning light on terrain vertices in world space and project the cloud tint in rebased scene space. Both fade out in daylight. Leave baked coordinates, storm coverage and hydrology unchanged.

## Black Gate and Towers of the Teeth runtime layer (v0.6.21)

On the shipped Middle-earth map, apply `blackGateHeight` after interpolation and before saved edits. The Morannon stands at (2680, 31, 1880), about 228 m southeast of the Dead Marshes. Local +Z points northwest toward the marshes. Keep the 288 m curved wall, double doors and both tower footings on the 31 m shelf. The towers rise from 18 m rock spurs. Seed the four assemblies and two landmarks once without moving existing placements.

On the centre line, smooth the grade from 31 m at Z 10 toward 5.5 m at Z 164. Blend back to the original heights over the last 44 m. Leave the marsh beyond the grade unchanged. Keep the Black Gate arrival at Z 92 on the graded forecourt and Towers of the Teeth at Z 210 on the original slope. Both face the closed doors. Keep the centre clear of scree and check both arrivals for dry, gentle terrain and collision clearance.

Cracked ash and gravel fade across the flats near Z 400, reaching roughly Z 550 in the centre. This surface tint leaves elevations and hydrology intact. The permanent Mordor storm uses a softened 184 m cloud transition with wind-shaped rolls reaching up to 120 m outside the rim. The ground lighting mask remains separate.

## Mount Doom camp

On the same Middle-earth bake, the server and client grade a saddle around `DOOM_CAMP` at (4656, 4092) after bilinear interpolation and before saved edits. Within 23 m, keep 18% of the natural relief around 342.38 m. Fade the adjustment smoothly to zero by 48 m. This leaves the source PNG and saved coordinates unchanged. On the unedited runtime terrain, the 30 m square averages 2.15° and peaks at 5.22° using half-metre spacing and the steeper 3 m rise on each axis.

## Rivendell runtime layer (v0.6.22)

Use landmark 18 at (−1068.759, 246.54, −2511.088) as the fixed origin. Local +Z points northwest across river 20 and +X points downstream. Apply `rivendellHeight` after interpolation and before edits. Blend the stepped shelf and upper cliff into the bake between local Z −163 and 72, within 92 m of the centre line. Grade only the opposite landing near Z 202. Keep the river span from Z 72 through 175 unchanged. Check the bridge crown at Z 114 against the actual water triangles.

The two channels at X ±26 follow different profiles in `cascade`. Use these for the terrain cuts, rocky banks and animated water. Start the ribbons inside the mountain and finish submerged at Z 103. Bend the lower ribbons independently of the channel centreline and submerge the banks before the final row. Fit the two foam patches to the local river slope near (−26, 98) and (26, 96). Three shorter visual cascades drain from the side vaults onto the slope. Keep the original river width, elevation and buoyancy mesh. The cascades and fountains are visual effects. Batch the gorge vegetation, ledges, falls and spray separately from the destructible architecture. Use the graded surface normals for cliff shading.

Retain the original Rivendell mark and add Council of Elrond at local (48, 0, 6) once. Use the shared yaw, datum and deck heights for all three seeded assemblies, even where their origins lie above the terrain. Keep the seven baked assets unchanged.

## Minas Tirith runtime layer (v0.6.23)

At the eastern foot of Mindolluin, subtract (2270, 3452) from world XZ and measure radius as `hypot(max(0, x), z / 0.92)`. The seven half ellipses have east radii of 105, 91, 80, 69, 58, 47 and 36 m. The outer wall spans 193.2 m north to south. The terraces rise from 30 to 180 m at 25 m intervals. Place the terrain 6 cm beneath the paving and smooth each rise over 2.1 m behind its retaining wall. Fade into the rear slope from X 2268 to 2254 and into the outer hillside from radius 108 to 126 m. Use the graded normals for cliff shading.

Run the 8 m wide paved road from the Great Gate at (2375, 30, 3452) to X 2391. Keep the apron level through the Minas Tirith mark at X 2389 and fade out by X 2396. The river mesh begins near X 2398 on this line. Verify clearance against the triangles along the bend. Apply grading before sparse edits and preserve the seven baked files, riverbed and water physics. The summit fountain uses a visual water surface only.

Install the three fixed assemblies at a common Y datum of 30 m. The White Tower destination is in the court at (2301, 180, 3455). Use the installed templates as the migration marker so deleting a structure or either landmark persists.

## Osgiliath runtime layer

On the shipped Middle-earth bake, apply `osgiliathHeight` after interpolation and before saved edits. Blend the outer edge of the banks over 16 m around X 2360–2605 and Z 3605–3678. Leave the channel within 61 m of X 2473 unchanged and ease the next 3 m into the quay grade. Use the same grade for the approach steps and the visual foundations. Keep the water mesh and level queries continuous beneath the surviving spans. The bridge deck, tower floor and four ledges on the southeast quay supply separate walking surfaces. Interpolate the 40 segments of each broken deck edge for walking support. Keep the approximately 49 m breach open to the riverbed and place the innermost cutwaters at X 2446.4 and 2499.6. Match the descending western street to the 11.36 m abutment and keep the 8.2 m quay walkable underneath. The west deck rises from the abutment to 14.7 m at X 2431. The eastern approach rises from 13 m to 15.2 m. Both use the same deck function for walking support and rendered paving.

## Minas Morgul runtime layer

Use `nearMorgul` and `morgulHeight` only on the Middle-earth grid. Blend the south approach and the north road and court beds into the sampled slope over up to 20 m. Leave the Morgulduin centreline, height samples beneath the main span, water triangles and levels unchanged. Derive the smooth stair bedding and stepped supports from the same slabs. Apply saved height and paint deltas last. Project cliff textures across the fractured outcrops on both flanks. The bridge deck, level at 146 m until z=3442 then descending to 142.58 m at z=3461, belongs to the destructible span, separately from the riverbed anchor at 137.4 m. Sample ordinary terrain and water again when the span is gone.
