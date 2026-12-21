# Release Notes

## v0.1.2 — 2026-12-21

Starter island, iPhone Safari framing, and the remaining world-safety fixes.

### Summary
v0.1.2 opens on a realistic island surrounded by water, keeps infinite chunk streaming beyond that island, and fixes the mobile all-blue load plus third-person overlay covering the character.

### Features
- Default heightfield is a lush island with shoreline, meadows, trees, alpine peak, stream, dock, cabin, and rocks
- Spawn stands on elevated island ground looking slightly down across props, shore, and sea
- Mobile Safari WebGL sizing, shader precision, pixel-ratio clamp, and touch-look
- Collapsible third-person and overlay panels, collapsed by default on narrow screens
- Server-issued visitor invites, safe cookie parsing, validated object transforms, capped terrain edits, and surfaced database save errors

### MCP tools
Same tool list as v0.1.0.

## v0.1.1 — 2026-12-21

Hardened live world control while keeping the same Quest, desktop, and MCP workflow.

### Summary
v0.1.1 keeps object coordinates and the v0.1.0 feature set, and tightens who can change the shared world, how template names are shown, and how large a single terrain edit can be.

### Features
- Signed-in builders and MCP clients with the app bearer token can edit the world
- Visitor share links stay read-only on the server
- Template names render as text
- Terrain sculpt and paint radii are capped
- Build-request text is length-limited and stripped of markup

### MCP tools
Same tool list as v0.1.0. Published MCP calls require `MCP_BEARER_TOKEN`.

## v0.1.0 — 2026-12-21

First playable Quest 3 XR World: a stereoscopic infinite landscape that Grok can edit live over MCP.

### Summary
v0.1.0 ships a clean starter world, persistent object coordinates, Building and Playing modes, a Google Maps-style jump map, and a Streamable HTTP MCP server at `/mcp`.

### Features
- Stereoscopic Three.js + WebXR world for Meta Quest 3, with desktop/phone orbit, WASD, and touch fallback
- `immersive-vr` and `immersive-ar` color passthrough toggle
- Smooth continuous heightfield terrain with stitched chunk normals and floating origin
- Elevation biomes with a configurable tree line, alpine rock, and snow-capped peaks
- Downhill water flow that follows steepest descent and pools in basins
- Realistic PBR starter assets: organic trees, rocks, timber cabin, lanterns, doors, switches, crates
- Building Mode tools: jump map (Satellite / Terrain / Street), gizmos, sculpt/paint, point-and-speak requests, snapshots, undo/redo
- Playing Mode interactions for doors, switches, lanterns, movable crates, and flowing water
- First/third-person cameras with a persisted third-person rig
- VR comfort options: teleport, smooth walk, free-fly, snap/smooth turn, vignette
- Spatial ambient audio and visitor/co-builder share links
- Version badge, `/api/version`, and in-app Release Notes

### MCP tools
`get_version`, `get_world_state`, `list_objects`, `add_object`, `update_object`, `move_object`, `delete_object`, `list_asset_templates`, `register_or_upgrade_template`, `set_environment`, `sculpt_terrain`, `paint_terrain`, `set_biome_rules`, `add_water_source`, `create_snapshot`, `list_snapshots`, `restore_snapshot`, `undo`, `redo`, `list_landmarks`, `add_landmark`, `teleport_user`, `get_pending_build_requests`, `resolve_build_request`, `capture_viewpoint`
