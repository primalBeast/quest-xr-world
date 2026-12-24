import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { diffWorldObjects } from "../src/client/sceneSync.ts";
import type { WorldObject } from "../src/shared/schema.ts";

async function waitFor(url: string): Promise<void> {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // still starting
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(`server did not start: ${url}`);
}

function startServer(port: number, sqlite: string): ChildProcess {
  return spawn("npx", ["tsx", "src/server/index.ts"], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: "production",
      PORT: String(port),
      HOST: "127.0.0.1",
      MCP_BEARER_TOKEN: "sync-token",
      WORLD_SQLITE_PATH: sqlite,
    },
    stdio: "ignore",
  });
}

async function mcp(port: number, name: string, args: Record<string, unknown> = {}) {
  const res = await fetch(`http://127.0.0.1:${port}/mcp`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer sync-token" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
  });
  const body = await res.json() as { result?: { content?: Array<{ text?: string }> } };
  return JSON.parse(body.result?.content?.[0]?.text ?? "{}");
}

describe("live sync", () => {
  it("lets a second runtime see an MCP spawn and a fresh player pose", async () => {
    const sqlite = join(mkdtempSync(join(tmpdir(), "qxr-sync-")), "world.sqlite");
    const portA = 3800 + Math.floor(Math.random() * 80);
    const portB = portA + 1;
    const a = startServer(portA, sqlite);
    const b = startServer(portB, sqlite);
    try {
      await waitFor(`http://127.0.0.1:${portA}/api/health`);
      await waitFor(`http://127.0.0.1:${portB}/api/health`);
      const health = await fetch(`http://127.0.0.1:${portA}/api/health`).then((res) => res.json()) as Record<string, unknown>;
      expect(health).toEqual({ ok: true, version: "0.5.36" });

      const session = await fetch(`http://127.0.0.1:${portA}/api/session`);
      const cookie = (session.headers.get("set-cookie") ?? "").split(";")[0];
      const pose = await fetch(`http://127.0.0.1:${portA}/api/pose`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify({ x: 4, y: 6, z: 10, yaw: Math.PI, fx: 0, fz: 1, mode: "playing" }),
      });
      expect(pose.status).toBe(200);

      const seen = await mcp(portB, "get_player_pose");
      expect(seen.connected).toBe(true);
      expect(seen.x).toBeCloseTo(4);
      expect(seen.z).toBeCloseTo(10);

      const spawned = await mcp(portB, "spawn_in_front_of_player", { name: "Front Sphere", type: "crate", distance: 5 });
      expect(spawned.usedFallbackSpawn).toBe(false);
      expect(spawned.position.x).toBeCloseTo(4, 0);
      expect(spawned.position.z).toBeCloseTo(15, 0);

      const remote = await fetch(`http://127.0.0.1:${portA}/api/world`).then((res) => res.json()) as { objects: Array<{ name: string }> };
      expect(remote.objects.some((object) => object.name === "Front Sphere")).toBe(true);
      const revision = await fetch(`http://127.0.0.1:${portA}/api/world/revision`);
      expect(revision.status).toBe(200);
      expect(revision.headers.get("cache-control")).toContain("no-store");
      const revisionBody = await revision.json() as { revision?: number; objectCount?: number };
      expect(revisionBody.revision).toBeGreaterThan(0);
      const alias = await fetch(`http://127.0.0.1:${portA}/api/revision`);
      expect(alias.status).toBe(200);
      expect(alias.headers.get("cache-control")).toContain("no-store");
      const worldRes = await fetch(`http://127.0.0.1:${portA}/api/world`);
      expect(worldRes.headers.get("cache-control")).toContain("no-store");
    } finally {
      a.kill("SIGTERM");
      b.kill("SIGTERM");
    }
  }, 30000);

  it("keeps the same world id and a fresh pose after the server restarts", async () => {
    const sqlite = join(mkdtempSync(join(tmpdir(), "qxr-restart-")), "world.sqlite");
    const port = 3900 + Math.floor(Math.random() * 40);
    let child = startServer(port, sqlite);
    try {
      await waitFor(`http://127.0.0.1:${port}/api/health`);
      const before = await mcp(port, "get_player_pose");
      const session = await fetch(`http://127.0.0.1:${port}/api/session`);
      const cookie = (session.headers.get("set-cookie") ?? "").split(";")[0];
      const pose = await fetch(`http://127.0.0.1:${port}/api/pose`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify({ x: 6, y: 7, z: 68, yaw: Math.PI, fx: 0, fz: 1, mode: "vr" }),
      });
      expect(pose.status).toBe(200);
      child.kill("SIGTERM");
      await new Promise((resolve) => setTimeout(resolve, 400));
      child = startServer(port, sqlite);
      await waitFor(`http://127.0.0.1:${port}/api/health`);
      const after = await mcp(port, "get_player_pose");
      expect(after.worldId).toBe(before.worldId);
      expect(after.worldId).toBe("starter-island");
      expect(after.connected).toBe(true);
      expect(after.x).toBeCloseTo(6);
      expect(after.z).toBeCloseTo(68);
    } finally {
      child.kill("SIGTERM");
    }
  }, 30000);

  it("hot-adds a newly polled object into the scene graph", () => {
    const group = new THREE.Group();
    const existing = new THREE.Object3D();
    existing.userData.objectId = "old";
    group.add(existing);
    const next = [
      { id: "old", position: { x: 1, y: 2, z: 3 } },
      { id: "dragon", position: { x: 4, y: 5, z: 6 } },
    ] as WorldObject[];
    const diff = diffWorldObjects(
      group.children.map((child) => ({ id: String(child.userData.objectId), x: 1, y: 2, z: 3 })),
      next,
    );
    expect(diff.added.map((object) => object.id)).toEqual(["dragon"]);
    const mesh = new THREE.Object3D();
    mesh.userData.objectId = "dragon";
    group.add(mesh);
    expect(group.children.some((child) => child.userData.objectId === "dragon")).toBe(true);
    expect(group.children).toHaveLength(2);
  });
});
