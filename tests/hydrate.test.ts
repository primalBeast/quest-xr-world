import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { openSqlite } from "../src/server/sqlite.ts";
import { openWorld } from "../src/server/world.ts";
import { WorldLibrary } from "../src/server/library.ts";

describe("legacy hydrate data", () => {
  it("imports a v0.5.20 catalog whose payload is an object and whose world is missing lists", () => {
    const dir = mkdtempSync(join(tmpdir(), "qxr-hydrate-"));
    const db = openSqlite(join(dir, "world.sqlite"));
    const world = openWorld(db);
    const library = new WorldLibrary(db, world);
    library.importCatalog({
      activeId: "world_legacy",
      worlds: [{
        id: "world_legacy",
        name: "Starter Island",
        preset: "starter-island",
        updatedAt: "2026-12-22T00:00:00.000Z",
        thumbnail: null,
        payload: {
          schemaVersion: 1,
          revision: 4,
          worldId: "world_legacy",
          worldName: "Starter Island",
          environment: world.environment,
          biomeRules: world.biomeRules,
          objects: [{ id: "legacy-crate", templateId: "crate", name: "Legacy Crate", position: { x: 1, y: 2, z: 3 }, rotation: { x: 0, y: 0, z: 0, w: 1 }, scale: { x: 1, y: 1, z: 1 } }],
        },
      }],
    });
    expect(library.activeId).toBe("world_legacy");
    expect(world.objects.get("legacy-crate")?.name).toBe("Legacy Crate");
    db.close();
  });

  it("boots an empty store and reports healthy", async () => {
    const port = 4100 + Math.floor(Math.random() * 40);
    const child: ChildProcess = spawn("npx", ["tsx", "src/server/index.ts"], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        NODE_ENV: "production",
        PORT: String(port),
        HOST: "127.0.0.1",
        MCP_BEARER_TOKEN: "hydrate-token",
        WORLD_SQLITE_PATH: join(mkdtempSync(join(tmpdir(), "qxr-hydrate-boot-")), "world.sqlite"),
      },
      stdio: "ignore",
    });
    try {
      const start = Date.now();
      let health: { ok?: boolean; version?: string; phase?: string } | null = null;
      while (Date.now() - start < 15000) {
        try {
          const res = await fetch(`http://127.0.0.1:${port}/api/health`);
          health = await res.json() as { ok?: boolean; version?: string; phase?: string };
          if (res.ok) break;
        } catch {
          // still starting
        }
        await new Promise((resolve) => setTimeout(resolve, 150));
      }
      expect(health).toEqual({ ok: true, version: "0.5.23" });
      const pose = await fetch(`http://127.0.0.1:${port}/mcp`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: "Bearer hydrate-token" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "get_player_pose", arguments: {} } }),
      });
      expect(pose.status).toBe(200);
      const body = await pose.json() as { result?: { structuredContent?: { worldId?: string } } };
      expect(body.result?.structuredContent?.worldId).toBeTruthy();
    } finally {
      child.kill("SIGTERM");
    }
  }, 20000);
});
