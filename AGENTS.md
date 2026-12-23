# AGENTS.md

Quest 3 XR World is a versioned WebXR app. Treat the world schema as durable.

## Versioning rule (mandatory)

**Every build must increment the version number and append a release-notes entry to `RELEASE_NOTES.md`.**

Also update:
- `package.json` `version`
- `src/shared/version.ts` `APP_VERSION`
- the in-app version badge (reads `/api/version`)

Do not ship a change without a new semver and a matching `RELEASE_NOTES.md` section.

## World schema

- Current `schemaVersion` is `1`.
- Object coordinates are stored in world space and must survive upgrades.
- Upgrade realism in place through templates, materials, LOD, and terrain rules. Never reshuffle placed `(x, y, z)` values.
- Local persistence uses SQLite at `data/world.sqlite`. Published hosting uses Postgres (`DATABASE_URL`) because the app disk is ephemeral.

## MCP

- Streamable HTTP endpoint: `/mcp`
- Optional bearer token: `MCP_BEARER_TOKEN` from app secrets. Never hardcode it.
- After any mutation, persist and broadcast to connected sessions.

## Visual bar

Keep terrain smooth and continuous. Stitch chunk edges and normals. Use natural PBR materials, organic props, atmospheric lighting, and reflective water. Avoid blocky voxel or cartoon styling.
