import { startServer, stopServer } from "./testServer.ts";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { openSqlite } from "../src/server/sqlite.ts";

let port: number;
let child: import("node:child_process").ChildProcess | undefined;
const sqlite = join(mkdtempSync(join(tmpdir(), "qxr-presence-")), "world.sqlite");
async function sessionCookie(): Promise<string> {
  const session = await fetch(`http://127.0.0.1:${port}/api/session`);
  return (session.headers.get("set-cookie") ?? "").split(";")[0];
}

async function postPose(clientId: string, x: number, z: number, deviceId = clientId, mode = "playing") {
  const res = await fetch(`http://127.0.0.1:${port}/api/pose`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: await sessionCookie() },
    body: JSON.stringify({ clientId, deviceId, name: clientId, device: "Desktop", x, y: 4, z, yaw: 0, fx: 0, fz: 1, mode }),
  });
  expect(res.status).toBe(200);
}

describe("multiplayer presence", () => {
  afterAll(() => child && stopServer(child));
  it("shows each client the other peer and never itself", async () => {
    const server = await startServer(sqlite, "presence-token");
    port = server.port;
    child = server.child;
    await postPose("client-a", 1, 2);
    await new Promise((resolve) => setTimeout(resolve, 220));
    await postPose("client-b", 8, 9);

    const forA = await fetch(`http://127.0.0.1:${port}/api/presence?clientId=client-a&deviceId=client-a`).then((res) => res.json()) as { peers: Array<{ clientId: string }> };
    const forB = await fetch(`http://127.0.0.1:${port}/api/presence?clientId=client-b&deviceId=client-b`).then((res) => res.json()) as { peers: Array<{ clientId: string; x: number }> };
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

  it("prunes presence rows older than 4 seconds", async () => {
    const db = openSqlite(sqlite);
    const row = db.prepare("select value from world_meta where key = ?").get("playerPresence") as { value: string };
    const peers = JSON.parse(row.value) as Array<{ clientId: string; updatedAt: number }>;
    for (const peer of peers) peer.updatedAt = Date.now() - 5_000;
    db.prepare("insert into world_meta(key, value) values(?, ?) on conflict(key) do update set value = excluded.value").run("playerPresence", JSON.stringify(peers));
    db.close();
    const listed = await fetch(`http://127.0.0.1:${port}/api/presence?clientId=client-a`).then((res) => res.json()) as { peers: unknown[] };
    expect(listed.peers).toEqual([]);
  });

  it("hides a reconnected session of the same device", async () => {
    await postPose("quest-old", -6249, -2241, "quest-device", "building");
    await new Promise((resolve) => setTimeout(resolve, 220));
    await postPose("quest-new", -6261, -2260, "quest-device", "vr");
    const listed = await fetch(`http://127.0.0.1:${port}/api/presence?clientId=quest-new&deviceId=quest-device`).then((res) => res.json()) as { peers: Array<{ clientId: string }> };
    expect(listed.peers.some((peer) => peer.clientId === "quest-old" || peer.clientId === "quest-new")).toBe(false);
    const other = await fetch(`http://127.0.0.1:${port}/api/presence?clientId=watcher&deviceId=ipad-device`).then((res) => res.json()) as { peers: Array<{ clientId: string; deviceId: string }> };
    expect(other.peers.map((peer) => peer.clientId)).toEqual(["quest-new"]);
  });

  it("lists live VR players for a read-only watcher", async () => {
    const res = await fetch(`http://127.0.0.1:${port}/api/pose`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie: await sessionCookie() },
      body: JSON.stringify({
        clientId: "quest-watch", deviceId: "quest-watch-device", name: "Quest 3", device: "Quest 3",
        x: 12, y: 18, z: -4, yaw: 0.2, pitch: 0.35, fx: 0, fy: 0.34, fz: -1, mode: "vr",
      }),
    });
    expect(res.status).toBe(200);
    const listed = await fetch(`http://127.0.0.1:${port}/api/watch`).then((item) => item.json()) as {
      players: Array<{ clientId: string; pitch: number; y: number; mode: string }>;
    };
    expect(listed.players.some((player) => player.clientId === "client-a")).toBe(false);
    const quest = listed.players.find((player) => player.clientId === "quest-watch");
    expect(quest).toMatchObject({ mode: "vr", y: 18 });
    expect(quest?.pitch).toBeCloseTo(0.35);
    const one = await fetch(`http://127.0.0.1:${port}/api/watch?session=quest-watch`).then((item) => item.json()) as {
      player: { clientId: string } | null;
    };
    expect(one.player?.clientId).toBe("quest-watch");
  });
});
