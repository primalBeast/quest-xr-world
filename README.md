# Quest 3 XR World

Stereoscopic WebXR infinite world for Meta Quest 3, co-built and controlled live via MCP.

**Every build must increment the version number and append a release-notes entry to `RELEASE_NOTES.md`.**

Current version: **0.5.19**

## What you get

- Desktop, phone, Quest 3 VR, and Quest 3 mixed-reality passthrough
- Chunked infinite terrain with floating origin, tree-line biomes, and downhill water
- Building Mode with a Satellite / Terrain / Street jump map
- Playing Mode with interactive doors, switches, lanterns, crates, and water
- Live MCP control at `/mcp` plus WebSocket sync

## Run locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

```bash
npm test
npm run build
npm start
```

## MCP

1. Open **Connect MCP** in the app and copy the `/mcp` URL.
2. Point a Streamable HTTP MCP client at that URL.
3. If `MCP_BEARER_TOKEN` is set in app secrets, send `Authorization: Bearer <token>`. The app never displays or returns that secret.
4. Call `tools/list`, then tools such as `add_object`, `set_environment`, or `capture_viewpoint`.

Object coordinates persist in schemaVersion 1 storage. Local runs use SQLite. The published app uses Postgres so placed objects stay put after restarts.

## Controls

- Desktop: WASD move, drag to look, wheel to change third-person distance
- Building Mode: jump map click to teleport, tools for place / sculpt / paint / water / point-and-speak
- Quest 3: Enter VR or MR Passthrough from the top bar
- Quest 3 left thumbstick: smooth move along headset facing; click for fly height in Building Mode
- Quest 3 right thumbstick: snap or smooth turn; push forward to aim a teleport arc and release to travel
- Quest 3 trigger: use the left-wrist tool menu or apply the active build tool at the laser hit; in Playing Mode, interact with doors, switches, lanterns, and crates
- Quest 3 grip: grab and move the aimed object; right stick adjusts distance, A/B rotate, release saves the new position
- Quest 3 X/Y: show or hide the left-wrist tool menu
- Hand tracking: pinch uses the same select action as the trigger

## Worlds

Open **Worlds** to create, rename, duplicate, or delete saved worlds. **Close World** saves a screenshot and returns to the World Manager. Presets: Starter Island, Archipelago, Alpine Valley, and Calm Ocean.

## Visitor links

Use **Share visitor link** for a read-only session. Add `?role=cobuilder` for a co-builder.
