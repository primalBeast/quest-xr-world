import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { openSqlite } from "../src/server/sqlite.ts";

const port = 3600 + Math.floor(Math.random() * 200);
const sqlite = join(mkdtempSync(join(tmpdir(), "qxr-presence-")), "world.sqlite");
let child: ChildProcess | undefined;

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

async function sessionCookie(): Promise<string> {
  const session = await fetch(`http://127.0.0.1:${port}/api/session`);
  return (session.headers.get("set-cookie") ?? "").split(";")[0];
}

async function postPose(clientId: string, x: number, z: number) {
  const res = await fetch(`http://127.0.0.1:${port}/api/pose`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: await sessionCookie() },
    body: JSON.stringify({ clientId, name: clientId, device: "Desktop", x, y: 4, z, yaw: 0, fx: 0, fz: 1, mode: "playing" }),
  });
  expect(res.status).toBe(200);
}

describe("multiplayer presence", () => {
  afterAll(() => child?.kill("SIGTERM"));

  it("shows each client the other peer and never itself", async () => {
    child = spawn("npx", ["tsx", "src/server/index.ts"], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        NODE_ENV: "production",
        PORT: String(port),
        HOST: "127.0.0.1",
        MCP_BEARER_TOKEN: "presence-token",
        WORLD_SQLITE_PATH: sqlite,
      },
      stdio: "ignore",
    });
    await waitFor(`http://127.0.0.1:${port}/api/health`);
    await postPose("client-a", 1, 2);
    await new Promise((resolve) => setTimeout(resolve, 220));
    await postPose("client-b", 8, 9);

    const forA = await fetch(`http://127.0.0.1:${port}/api/presence?clientId=client-a`).then((res) => res.json()) as { peers: Array<{ clientId: string }> };
    const forB = await fetch(`http://127.0.0.1:${port}/api/presence?clientId=client-b`).then((res) => res.json()) as { peers: Array<{ clientId: string; x: number }> };
    expect(forA.peers.map((peer) => peer.clientId)).toEqual(["client-b"]);
    expect(forB.peers.map((peer) => peer.clientId)).toEqual(["client-a"]);
    expect(forA.peers.some((peer) => peer.clientId === "client-a")).toBe(false);

    const poseRes = await fetch(`http://127.0.0.1:${port}/mcp`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer presence-token" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "get_player_pose", arguments: {} } }),
    });
    const poseBody = await poseRes.json() as { result?: { content?: Array<{ text?: string }> } };
    const pose = JSON.parse(poseBody.result?.content?.[0]?.text ?? "{}") as { x: number; z: number; connected: boolean };
    expect(pose.connected).toBe(true);
    expect(pose.x).toBeCloseTo(8);
    expect(pose.z).toBeCloseTo(9);
  }, 20000);

  it("prunes presence rows older than 25 seconds", async () => {
    const db = openSqlite(sqlite);
    const row = db.prepare("select value from world_meta where key = ?").get("playerPresence") as { value: string };
    const peers = JSON.parse(row.value) as Array<{ clientId: string; updatedAt: number }>;
    for (const peer of peers) peer.updatedAt = Date.now() - 26_000;
    db.prepare("insert into world_meta(key, value) values(?, ?) on conflict(key) do update set value = excluded.value").run("playerPresence", JSON.stringify(peers));
    db.close();
    const listed = await fetch(`http://127.0.0.1:${port}/api/presence?clientId=client-a`).then((res) => res.json()) as { peers: unknown[] };
    expect(listed.peers).toEqual([]);
  });
});
