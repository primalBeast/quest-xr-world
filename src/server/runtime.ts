import { island, installIsland, islandFolder, loadIsland } from "../shared/heightmap.ts";
import { destinations, type PortalGrip } from "../shared/portal.ts";
import type { IncomingMessage, ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { ForceKind } from "../shared/physics.ts";
import { APP_VERSION, SCHEMA_VERSION } from "../shared/version.ts";
import { appCommit } from "./commit.ts";
import {
  acceptBugReport,
  getStoredReport,
  listBugReportSummaries,
  bindBugAuth,
  bugAuthFor,
  noteLiveSession,
  pendingBugRequest,
  adoptPendingBug,
  currentPendingBug,
  finishPendingBug,
  rememberReports,
  reportsLoaded,
  requestBugReport,
} from "./bugReports.ts";
import { BUG_REPORT_LIVE_MS } from "../shared/bugReport.ts";
import type { BugReportInput, StoredBugReport } from "../shared/bugReport.ts";
import { defaultCameraRig, type CameraRig, type Vec3 } from "../shared/schema.ts";
import { openWorld, WorldEngine } from "./world.ts";
import { WorldLibrary } from "./library.ts";
import { createMemoryStore, type WorldStore } from "./store.ts";
import { callTool, MCP_TOOLS, mcpInitialize } from "./mcp.ts";
import { listVrControllerActions } from "../shared/vrControllerConfig.ts";
import {
  ensureVrControllerConfig,
  getVrControllerConfig,
  loadVrControllerConfig,
  patchVrControllerConfig,
  resetVrControllerConfig,
  setVrControllerBinding,
} from "./vrControllers.ts";
import { randomBytes } from "node:crypto";
import { databaseUrl, sql, usingPostgres } from "./pg.ts";
import { sampleHeight } from "../shared/terrain.ts";
import { dragonRecipe, validateCompositeParts } from "../shared/composite.ts";
import { getIdentity } from "../../cursor/identity.ts";
import {
  createSession,
  setCookieSecret,
  mcpAuthorized,
  mcpToken,
  publishedApp,
  bearerMatches,
  isConfiguredOwner,
  readSession,
  requireWriter,
  sanitizeText,
  type SessionRole,
} from "./auth.ts";

type LiveSocket = {
  readyState: number;
  send(data: string): void;
  on(event: "message", listener: (raw: unknown) => void): void;
  on(event: "close", listener: () => void): void;
};

type SocketServer = {
  on(event: "connection", listener: (socket: LiveSocket, req: IncomingMessage) => void): void;
};

type ClientInfo = {
  id: string;
  role: "builder" | "visitor" | "cobuilder";
  name: string;
  position: Vec3;
  yaw: number;
  forward: { x: number; z: number };
  worldId: string;
  mode: string;
  clientId: string;
  device: string;
  updatedAt: number;
  authSessionId: string;
  socket: LiveSocket;
};

type StoredPose = {
  worldId: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  fx: number;
  fz: number;
  fy?: number;
  pitch?: number;
  mode: string;
  updatedAt: number;
};

type PresencePeer = {
  clientId: string;
  worldId: string;
  name: string;
  device: string;
  deviceId: string;
  accent: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  fx: number;
  fz: number;
  fy: number;
  pitch: number;
  mode: string;
  updatedAt: number;
};

const PRESENCE_TTL_MS = 4_000;
const localPresence = new Map<string, PresencePeer>();

let storedPose: StoredPose | null = null;

function parseJson<T>(raw: string | undefined): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

const POSE_KEY = "active";
const POSE_LIVE_MS = 15_000;

async function loadStoredPose(): Promise<void> {
  if (!usingPostgres()) {
    const row = worldDb?.prepare("select value from world_meta where key = ?").get("playerPose") as { value?: string } | undefined;
    const parsed = parseJson<StoredPose>(row?.value);
    if (parsed && [parsed.x, parsed.y, parsed.z, parsed.yaw].every((value) => Number.isFinite(value))) storedPose = parsed;
    return;
  }
  await sql(`create table if not exists player_pose (world_id text primary key, payload text not null, updated_at timestamptz not null default now())`);
  const rows = await sql<{ payload: string; updated_at: string | Date }>("select payload, updated_at from player_pose where world_id = $1", [POSE_KEY]);
  const parsed = parseJson<StoredPose>(rows[0]?.payload);
  if (parsed && [parsed.x, parsed.y, parsed.z, parsed.yaw].every((value) => Number.isFinite(value))) {
    const stamped = rows[0]?.updated_at ? Date.parse(String(rows[0].updated_at)) : parsed.updatedAt;
    storedPose = { ...parsed, worldId: parsed.worldId && parsed.worldId !== POSE_KEY ? parsed.worldId : POSE_KEY, updatedAt: Number.isFinite(stamped) ? stamped : parsed.updatedAt };
  }
}

function shouldKeepStoredPose(next: StoredPose): boolean {
  if (!storedPose) return false;
  const storedFresh = Date.now() - storedPose.updatedAt < POSE_LIVE_MS;
  return storedFresh && storedPose.mode === "vr" && next.mode !== "vr";
}

async function saveStoredPose(pose: StoredPose): Promise<void> {
  if (shouldKeepStoredPose(pose)) return;
  storedPose = { ...pose, worldId: pose.worldId || POSE_KEY };
  if (!usingPostgres()) {
    worldDb?.prepare("insert into world_meta(key, value) values(?, ?) on conflict(key) do update set value = excluded.value").run("playerPose", JSON.stringify(storedPose));
    return;
  }
  await sql(
    "insert into player_pose(world_id, payload, updated_at) values ($1, $2, now()) on conflict (world_id) do update set payload = excluded.payload, updated_at = now()",
    [POSE_KEY, JSON.stringify(storedPose)],
  );
}

function cleanLabel(value: unknown, fallback: string, max = 40): string {
  const text = String(value ?? "").replace(/[^\w .+-]/g, "").trim().slice(0, max);
  return text || fallback;
}

function cleanClientId(value: unknown): string {
  return String(value ?? "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 80);
}

function accentFor(clientId: string, accent: unknown): string {
  if (typeof accent === "string" && /^#[0-9a-fA-F]{6}$/.test(accent)) return accent.toLowerCase();
  let hash = 0;
  for (let i = 0; i < clientId.length; i++) hash = (hash * 33 + clientId.charCodeAt(i)) >>> 0;
  return `#${(hash & 0xffffff).toString(16).padStart(6, "0")}`;
}

async function ensurePresenceTable(): Promise<void> {
  if (!usingPostgres()) return;
  await sql(`create table if not exists player_presence (
    client_id text primary key,
    world_id text not null,
    name text not null,
    device text not null,
    device_id text not null default '',
    accent text not null,
    x double precision,
    y double precision,
    z double precision,
    yaw double precision,
    fx double precision,
    fz double precision,
    fy double precision not null default 0,
    pitch double precision not null default 0,
    mode text not null,
    updated_at bigint not null
  )`);
  await sql(`alter table player_presence add column if not exists device_id text not null default ''`);
  await sql(`alter table player_presence add column if not exists fy double precision not null default 0`);
  await sql(`alter table player_presence add column if not exists pitch double precision not null default 0`);
}

function readLocalPresence(): void {
  const row = worldDb?.prepare("select value from world_meta where key = ?").get("playerPresence") as { value?: string } | undefined;
  const parsed = parseJson<PresencePeer[]>(row?.value);
  localPresence.clear();
  for (const peer of parsed ?? []) localPresence.set(peer.clientId, { ...peer, deviceId: peer.deviceId ?? "" });
}

function writeLocalPresence(): void {
  worldDb?.prepare("insert into world_meta(key, value) values(?, ?) on conflict(key) do update set value = excluded.value").run(
    "playerPresence",
    JSON.stringify([...localPresence.values()]),
  );
}

async function prunePresence(now = Date.now()): Promise<void> {
  const cutoff = now - PRESENCE_TTL_MS;
  if (usingPostgres()) {
    await ensurePresenceTable();
    await sql("delete from player_presence where updated_at < $1", [cutoff]);
    return;
  }
  readLocalPresence();
  for (const [id, peer] of localPresence) {
    if (peer.updatedAt < cutoff) localPresence.delete(id);
  }
  writeLocalPresence();
}

function sameDevice(peer: PresencePeer, deviceId: string): boolean {
  return Boolean(deviceId) && peer.deviceId === deviceId;
}

async function savePresence(peer: PresencePeer): Promise<void> {
  await prunePresence(peer.updatedAt);
  if (peer.deviceId) {
    const current = usingPostgres()
      ? (await sql<PresencePeer & { client_id: string; device_id: string; updated_at: number; mode: string }>(
        "select client_id, device_id, mode, updated_at from player_presence where device_id = $1",
        [peer.deviceId],
      )).map((row) => ({ clientId: row.client_id, deviceId: row.device_id, mode: row.mode, updatedAt: Number(row.updated_at) }))
      : [...localPresence.values()].filter((item) => item.deviceId === peer.deviceId);
    const liveVr = current.find((item) => item.mode === "vr" && peer.updatedAt - item.updatedAt < 2_000 && item.clientId !== peer.clientId);
    if (liveVr && peer.mode !== "vr") return;
  }
  if (usingPostgres()) {
    if (peer.deviceId) await sql("delete from player_presence where device_id = $1 and client_id <> $2", [peer.deviceId, peer.clientId]);
    await sql(
      `insert into player_presence(client_id, world_id, name, device, device_id, accent, x, y, z, yaw, fx, fz, fy, pitch, mode, updated_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
       on conflict (client_id) do update set
         world_id = excluded.world_id, name = excluded.name, device = excluded.device, device_id = excluded.device_id, accent = excluded.accent,
         x = excluded.x, y = excluded.y, z = excluded.z, yaw = excluded.yaw, fx = excluded.fx, fz = excluded.fz,
         fy = excluded.fy, pitch = excluded.pitch, mode = excluded.mode, updated_at = excluded.updated_at`,
      [peer.clientId, peer.worldId, peer.name, peer.device, peer.deviceId, peer.accent, peer.x, peer.y, peer.z, peer.yaw, peer.fx, peer.fz, peer.fy, peer.pitch, peer.mode, peer.updatedAt],
    );
    return;
  }
  if (peer.deviceId) {
    for (const [id, item] of localPresence) {
      if (item.deviceId === peer.deviceId && id !== peer.clientId) localPresence.delete(id);
    }
  }
  localPresence.set(peer.clientId, peer);
  writeLocalPresence();
}

async function listPresence(clientId: string, deviceId = ""): Promise<PresencePeer[]> {
  await prunePresence();
  const worldId = library.activeId || "active";
  const own = (peer: PresencePeer) => peer.clientId === clientId || sameDevice(peer, deviceId);
  if (usingPostgres()) {
    const rows = await sql<PresencePeer & { client_id: string; world_id: string; device_id: string; updated_at: number }>(
      "select client_id, world_id, name, device, device_id, accent, x, y, z, yaw, fx, fz, fy, pitch, mode, updated_at from player_presence where world_id = $1 and updated_at >= $2",
      [worldId, Date.now() - PRESENCE_TTL_MS],
    );
    return rows
      .map((row) => presenceFromRow(row))
      .filter((peer) => !own(peer));
  }
  return [...localPresence.values()].filter((peer) => !own(peer) && peer.worldId === worldId);
}

function presenceFromRow(row: PresencePeer & { client_id?: string; world_id?: string; device_id?: string; updated_at?: number }): PresencePeer {
  return {
    clientId: String(row.clientId ?? row.client_id ?? ""),
    worldId: String(row.worldId ?? row.world_id ?? ""),
    name: row.name,
    device: row.device,
    deviceId: String(row.deviceId ?? row.device_id ?? ""),
    accent: row.accent,
    x: Number(row.x),
    y: Number(row.y),
    z: Number(row.z),
    yaw: Number(row.yaw),
    fx: Number(row.fx),
    fz: Number(row.fz),
    fy: Number(row.fy ?? 0),
    pitch: Number(row.pitch ?? 0),
    mode: row.mode,
    updatedAt: Number(row.updatedAt ?? row.updated_at ?? 0),
  };
}

async function listWatchPlayers(): Promise<PresencePeer[]> {
  await prunePresence();
  const worldId = library.activeId || "active";
  if (usingPostgres()) {
    await ensurePresenceTable();
    const rows = await sql<PresencePeer & { client_id: string; world_id: string; device_id: string; updated_at: number }>(
      "select client_id, world_id, name, device, device_id, accent, x, y, z, yaw, fx, fz, fy, pitch, mode, updated_at from player_presence where updated_at >= $1 and mode = $2",
      [Date.now() - PRESENCE_TTL_MS, "vr"],
    );
    return rows.map((row) => presenceFromRow(row)).filter((peer) => !peer.worldId || peer.worldId === worldId || peer.worldId === "active");
  }
  return [...localPresence.values()]
    .filter((peer) => peer.mode === "vr" && (!peer.worldId || peer.worldId === worldId || peer.worldId === "active"))
    .map((peer) => ({ ...peer, fy: peer.fy ?? 0, pitch: peer.pitch ?? 0 }));
}

async function refreshLiveSessionsFromPresence(): Promise<void> {
  await prunePresence();
  const peers = usingPostgres()
    ? await sql<PresencePeer>("select client_id, world_id, name, device, accent, x, y, z, yaw, fx, fz, fy, pitch, mode, updated_at from player_presence where updated_at >= $1", [Date.now() - PRESENCE_TTL_MS])
    : [...localPresence.values()];
  for (const peer of peers) {
    const clientId = "clientId" in peer ? String(peer.clientId) : String((peer as PresencePeer & { client_id?: string }).client_id ?? "");
    if (!clientId) continue;
    noteLiveSession({
      sessionId: clientId,
      clientId,
      device: peer.device,
      mode: peer.mode,
      worldId: peer.worldId,
      updatedAt: Number(peer.updatedAt),
    });
  }
  if (storedPose && Date.now() - storedPose.updatedAt < POSE_LIVE_MS) {
    noteLiveSession({
      sessionId: "live-pose",
      clientId: "live-pose",
      device: storedPose.mode === "vr" ? "Quest 3" : "Desktop",
      mode: storedPose.mode,
      worldId: storedPose.worldId,
      updatedAt: storedPose.updatedAt,
    });
  }
}

type SharedPending = { requestId: string; sessionId: string; authSessionId: string; description: string };

async function saveSharedPending(request: SharedPending): Promise<void> {
  const payload = JSON.stringify(request);
  if (usingPostgres()) {
    await sql(`create table if not exists bug_channel (id text primary key, payload text not null, updated_at timestamptz not null default now())`);
    await sql("insert into bug_channel(id, payload, updated_at) values ('pending', $1, now()) on conflict (id) do update set payload = excluded.payload, updated_at = now()", [payload]);
    return;
  }
  worldDb?.prepare("insert into world_meta(key, value) values(?, ?) on conflict(key) do update set value = excluded.value").run("bugPending", payload);
}

async function loadSharedPending(sessionId: string): Promise<{ requestId: string; description: string; sessionId: string; authSessionId: string } | null> {
  let parsed: SharedPending | null = null;
  if (usingPostgres()) {
    await sql(`create table if not exists bug_channel (id text primary key, payload text not null, updated_at timestamptz not null default now())`);
    const rows = await sql<{ payload: string }>("select payload from bug_channel where id = 'pending'");
    parsed = parseJson<SharedPending>(rows[0]?.payload);
  } else {
    const row = worldDb?.prepare("select value from world_meta where key = ?").get("bugPending") as { value?: string } | undefined;
    parsed = parseJson<SharedPending>(row?.value);
  }
  if (!parsed?.requestId || !parsed.authSessionId) return null;
  if (!sessionId || parsed.authSessionId !== sessionId) return null;
  return parsed;
}

function publicPendingBug(pending: { requestId: string; description: string } | null) {
  return pending ? { requestId: pending.requestId, description: pending.description } : null;
}

async function saveBugAuth(clientId: string, authSessionId: string): Promise<void> {
  const payload = JSON.stringify({ clientId, authSessionId, updatedAt: Date.now() });
  if (usingPostgres()) {
    await sql(`create table if not exists bug_channel (id text primary key, payload text not null, updated_at timestamptz not null default now())`);
    await sql("insert into bug_channel(id, payload, updated_at) values ($1, $2, now()) on conflict (id) do update set payload = excluded.payload, updated_at = now()", [`auth:${clientId}`, payload]);
    return;
  }
  worldDb?.prepare("insert into world_meta(key, value) values(?, ?) on conflict(key) do update set value = excluded.value").run(`bugAuth:${clientId}`, payload);
}

async function loadBugAuth(): Promise<void> {
  const rows: Array<{ payload: string }> = [];
  if (usingPostgres()) {
    await sql(`create table if not exists bug_channel (id text primary key, payload text not null, updated_at timestamptz not null default now())`);
    rows.push(...await sql<{ payload: string }>("select payload from bug_channel where id like 'auth:%'"));
  } else {
    rows.push(...((worldDb?.prepare("select value as payload from world_meta where key like 'bugAuth:%'").all() ?? []) as Array<{ payload: string }>));
  }
  for (const row of rows) {
    const parsed = parseJson<{ clientId?: string; authSessionId?: string; updatedAt?: number }>(row.payload);
    if (!parsed?.clientId || !parsed.authSessionId) continue;
    if (parsed.updatedAt && Date.now() - parsed.updatedAt >= BUG_REPORT_LIVE_MS) continue;
    bindBugAuth(parsed.clientId, parsed.authSessionId);
  }
}

async function clearSharedPending(): Promise<void> {
  if (usingPostgres()) {
    await sql("delete from bug_channel where id = 'pending'");
    return;
  }
  worldDb?.prepare("delete from world_meta where key = ?").run("bugPending");
}

async function saveSharedResponse(requestId: string, report: StoredBugReport): Promise<void> {
  const payload = JSON.stringify({ requestId, report });
  if (usingPostgres()) {
    await sql(`create table if not exists bug_channel (id text primary key, payload text not null, updated_at timestamptz not null default now())`);
    await sql("insert into bug_channel(id, payload, updated_at) values ('response', $1, now()) on conflict (id) do update set payload = excluded.payload, updated_at = now()", [payload]);
    return;
  }
  worldDb?.prepare("insert into world_meta(key, value) values(?, ?) on conflict(key) do update set value = excluded.value").run("bugResponse", payload);
}

async function loadSharedResponse(): Promise<StoredBugReport | null> {
  let parsed: { requestId?: string; report?: StoredBugReport } | null = null;
  if (usingPostgres()) {
    const rows = await sql<{ payload: string }>("select payload from bug_channel where id = 'response'").catch(() => []);
    parsed = parseJson(rows[0]?.payload);
  } else {
    const row = worldDb?.prepare("select value from world_meta where key = ?").get("bugResponse") as { value?: string } | undefined;
    parsed = parseJson(row?.value);
  }
  const pending = currentPendingBug();
  if (!parsed?.report || !pending || parsed.requestId !== pending.requestId) return null;
  return parsed.report;
}

async function loadBugReports(): Promise<void> {
  if (reportsLoaded()) return;
  await ensureStore();
  const saved: StoredBugReport[] = [];
  if (usingPostgres()) {
    await sql(`create table if not exists bug_reports (id text primary key, payload text not null, created_at timestamptz not null default now())`);
    const rows = await sql<{ payload: string }>("select payload from bug_reports order by created_at desc limit 40");
    for (const row of rows) {
      try { saved.push(JSON.parse(row.payload) as StoredBugReport); } catch { /* skip a damaged row */ }
    }
  } else {
    worldDb?.prepare("create table if not exists bug_reports (id text primary key, payload text not null, created_at text not null)").run();
    const rows = (worldDb?.prepare("select payload from bug_reports order by created_at desc limit 40").all() ?? []) as Array<{ payload: string }>;
    for (const row of rows) {
      try { saved.push(JSON.parse(row.payload) as StoredBugReport); } catch { /* skip a damaged row */ }
    }
  }
  rememberReports(saved);
}

async function saveBugReport(report: StoredBugReport): Promise<void> {
  const payload = JSON.stringify(report);
  if (usingPostgres()) {
    await sql(`create table if not exists bug_reports (id text primary key, payload text not null, created_at timestamptz not null default now())`);
    await sql("insert into bug_reports(id, payload, created_at) values ($1, $2, now()) on conflict (id) do update set payload = excluded.payload", [report.id, payload]);
    await sql("delete from bug_reports where id not in (select id from bug_reports order by created_at desc limit 40)");
    return;
  }
  worldDb?.prepare("create table if not exists bug_reports (id text primary key, payload text not null, created_at text not null)").run();
  worldDb?.prepare("insert into bug_reports(id, payload, created_at) values (?, ?, ?) on conflict(id) do update set payload = excluded.payload").run(report.id, payload, report.timestamp);
  worldDb?.prepare("delete from bug_reports where id not in (select id from bug_reports order by created_at desc limit 40)").run();
}

function latestPose() {
  let best: ClientInfo | null = null;
  for (const client of clients.values()) {
    if (!best || client.updatedAt > best.updatedAt) best = client;
  }
  if (best && (!storedPose || best.updatedAt >= storedPose.updatedAt)) return best;
  if (!storedPose) return null;
  return {
    position: { x: storedPose.x, y: storedPose.y, z: storedPose.z },
    yaw: storedPose.yaw,
    forward: { x: storedPose.fx, z: storedPose.fz },
    worldId: storedPose.worldId,
    updatedAt: storedPose.updatedAt,
  };
}

function groundAt(x: number, z: number): number {
  const height = sampleHeight(x, z, world.biomeRules, world.terrain);
  return Math.max(height, world.biomeRules.waterLevel);
}

function yawQuat(yaw: number) {
  return { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
}

let world!: WorldEngine;
let library!: WorldLibrary;
const clients = new Map<LiveSocket, ClientInfo>();
const sessions = new Map<string, { createdAt: number }>();
const poseWrites = new Map<string, number>();
let storeReady: Promise<void> | null = null;

async function openStore(): Promise<WorldStore> {
  if (usingPostgres()) return createMemoryStore();
  const { openSqlite } = await import("./sqlite.ts");
  return openSqlite(process.env.WORLD_SQLITE_PATH ?? "data/world.sqlite");
}

const appRoot = join(dirname(fileURLToPath(import.meta.url)), "../..");
let islandLoad: Promise<void> | null = null;

async function readIslandFile(name: string): Promise<Uint8Array> {
  const roots = [process.cwd(), appRoot];
  const folders = [
    "public" + islandFolder,
    "dist" + islandFolder,
    "public/__cursor/assets/worlds/middle-earth/",
    "dist/__cursor/assets/worlds/middle-earth/",
  ];
  for (const root of roots) {
    for (const folder of folders) {
      try { return await readFile(join(root, folder, name)); }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
    }
  }
  const port = process.env.PORT ?? "3000";
  const urls = [
    `http://127.0.0.1:${port}${islandFolder}${name}`,
    `http://127.0.0.1:${port}/__cursor/assets/worlds/middle-earth/${name}`,
    `https://quest-xr-world.apps.grok.bot${islandFolder}${name}`,
    `https://quest-xr-world.apps.grok.bot/__cursor/assets/worlds/middle-earth/${name}`,
  ];
  let last: unknown;
  for (const url of urls) {
    try {
      const response = await fetch(url);
      if (!response.ok) {
        last = new Error(`${name} ${response.status}`);
        continue;
      }
      return new Uint8Array(await response.arrayBuffer());
    } catch (error) {
      last = error;
    }
  }
  throw last ?? Object.assign(new Error(name), { code: "ENOENT" });
}

async function ensureIsland(): Promise<void> {
  if (island) return;
  islandLoad ??= loadIsland(readIslandFile).then((data) => { installIsland(data); }).catch((error) => {
    islandLoad = null;
    throw error;
  });
  await islandLoad;
}

export async function activateIslandWorld(): Promise<void> {
  await ensureRuntime();
  try { await ensureIsland(); }
  catch (error) {
    console.warn("Middle-earth unavailable", error);
    return;
  }
  if (!library) return;
  const migrated=library.openDefaultWorld();
  if (library.activeId) library.saveActive();
  if (migrated) await persistPostgres();
}

async function bootStore(): Promise<void> {
  if (world && library) return;
  try { await ensureIsland(); }
  catch (error) {
    console.warn("Middle-earth unavailable", error);
  }
  const db = await openStore();
  worldDb = db;
  world = openWorld(db);
  library = new WorldLibrary(db, world);
  if (!usingPostgres()) library.migrate();
  world.onChange((event) => {
    broadcast({ type: event.type, payload: event.payload, revision: world.revision, state: event.type === "world" ? publicWorldState(world.getState(), false) : undefined });
  });
}

function ensureStore(): Promise<void> {
  storeReady ??= bootStore().catch((error: unknown) => {
    storeReady = null;
    throw error;
  });
  return storeReady;
}

let lastHydrateAt = 0;
let lastBlobStamp = "";
let worldDb: WorldStore | null = null;
let cookieReady = false;
let runtimePhase: "store" | "cookie" | "hydrate" | "pose" = "store";

async function blobStamp(): Promise<string> {
  const rows = await sql<{ updated_at: string | Date }>("select updated_at from world_blob where id = $1", ["main"]);
  const stamp = rows[0]?.updated_at;
  return stamp ? String(stamp) : "";
}

async function refreshWorldIfStale(): Promise<void> {
  await ensureStore();
  if (usingPostgres()) {
    await sql(`create table if not exists world_blob (id text primary key, payload text not null, updated_at timestamptz not null default now())`);
    const stamp = await blobStamp();
    if (!lastBlobStamp || !stamp || stamp !== lastBlobStamp) {
      try {
        await hydrateFromPostgres();
      } catch (error) {
        console.error("[hydrate] postgres hydrate failed", error);
        if (!library.activeId) {
          library.migrate();
          library.saveActive();
        }
      }
    }
    try {
      await loadVrControllerConfig(worldDb);
    } catch (error) {
      console.error("[hydrate] controller config refresh failed", error);
    }
    return;
  }
  const stored = Number((worldDb?.prepare("select value from world_meta where key = ?").get("revision") as { value?: string } | undefined)?.value ?? world.revision);
  if (stored !== world.revision) {
    world.load();
    library.migrate();
  }
}

async function hydrateFromPostgres(): Promise<void> {
  if (!usingPostgres()) return;
  await sql(`create table if not exists world_blob (id text primary key, payload text not null, updated_at timestamptz not null default now())`);
  const rows = await sql<{ payload: string }>("select payload from world_blob where id = $1", ["main"]);
  const main = parseJson<Parameters<WorldEngine["restoreFromState"]>[0]>(rows[0]?.payload);
  if (main) {
    try {
      world.restoreFromState(main);
    } catch (error) {
      console.error("[hydrate] main world restore failed", error);
    }
  }
  const access = await sql<{ payload: string }>("select payload from world_blob where id = $1", ["access"]);
  const parsed = parseJson<{ ownerSub?: string; roleGrants?: Array<[string, "builder" | "visitor" | "cobuilder"]> }>(access[0]?.payload);
  if (parsed) {
    world.ownerSub = parsed.ownerSub ?? world.ownerSub;
    world.roleGrants.clear();
    for (const [sub, role] of parsed.roleGrants ?? []) world.roleGrants.set(sub, role);
  }
  const catalog = await sql<{ payload: string }>("select payload from world_blob where id = $1", ["catalog"]);
  const imported = parseJson<Parameters<WorldLibrary["importCatalog"]>[0]>(catalog[0]?.payload);
  let upgradedIsland = false;
  let restored = false;
  const beforeActive = library.activeId;
  if (imported?.worlds?.length) {
    try {
      upgradedIsland = library.importCatalog(imported);
      restored = true;
    } catch (error) {
      console.error("[hydrate] catalog import failed", error);
    }
  }
  if (!restored && main) {
    try {
      const recoveredId = typeof main.worldId === "string" && main.worldId ? main.worldId : "starter-island";
      upgradedIsland = library.importCatalog({
        activeId: recoveredId,
        worlds: [{
          id: recoveredId,
          name: main.worldName || "Starter Island",
          preset: main.startPreset ?? "starter-island",
          updatedAt: main.updatedAt || new Date().toISOString(),
          thumbnail: main.thumbnail ?? null,
          payload: JSON.stringify({ ...main, worldId: recoveredId }),
        }],
      });
      restored = true;
    } catch (error) {
      console.error("[hydrate] main world recovery failed", error);
    }
  }
  if (!restored) {
    library.migrate();
    library.saveActive();
  }
  try {
    world.ensureIslandPreset();
    world.repairStarterIsland();
    upgradedIsland=library.openDefaultWorld() || upgradedIsland;
    if (library.activeId) library.saveActive();
  } catch (error) {
    console.error("[hydrate] island repair failed", error);
  }
  try {
    await loadVrControllerConfig(worldDb);
  } catch (error) {
    console.error("[hydrate] controller config load failed", error);
  }
  if (!main || upgradedIsland || library.activeId !== beforeActive) await persistPostgres();
  lastBlobStamp = await blobStamp();
  lastHydrateAt = Date.now();
}

async function persistPostgres(): Promise<void> {
  if (!usingPostgres()) return;
  const active=world.getState();
  if (active.worldId==="starter-island") active.christmasRepair50=true;
  const payload = JSON.stringify(active);
  await sql(
    "insert into world_blob(id, payload, updated_at) values ($1, $2, now()) on conflict (id) do update set payload = excluded.payload, updated_at = now()",
    ["main", payload],
  );
  await sql(
    "insert into world_blob(id, payload, updated_at) values ($1, $2, now()) on conflict (id) do update set payload = excluded.payload, updated_at = now()",
    ["access", JSON.stringify({ ownerSub: world.ownerSub, roleGrants: [...world.roleGrants.entries()] })],
  );
  library.saveActive();
  await sql(
    "insert into world_blob(id, payload, updated_at) values ($1, $2, now()) on conflict (id) do update set payload = excluded.payload, updated_at = now()",
    ["catalog", JSON.stringify(library.exportCatalog())],
  );
  lastBlobStamp = await blobStamp();
  lastHydrateAt = Date.now();
}

function json(res: ServerResponse, status: number, body: unknown): void {
  const data = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store, no-cache, must-revalidate",
  });
  res.end(data);
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 2_000_000) throw new Error("Payload too large");
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function spawnComposite(args: Record<string, unknown>) {
  const x = Number(args.x);
  const z = Number(args.z);
  if (!Number.isFinite(x) || !Number.isFinite(z)) throw new Error("x and z are required");
  const yOffset = Number.isFinite(Number(args.yOffset)) ? Number(args.yOffset) : 0;
  const y = Number.isFinite(Number(args.y)) ? Number(args.y) : groundAt(x, z) + yOffset;
  const scale = Number.isFinite(Number(args.scale)) ? Math.min(8, Math.max(0.1, Number(args.scale))) : 1;
  const parts = validateCompositeParts(args.parts);
  return world.addObject({
    templateId: "custom_composite",
    name: String(args.name ?? "Composite").slice(0, 80),
    position: { x, y, z },
    rotation: typeof args.yaw === "number" ? yawQuat(args.yaw) : undefined,
    scale: { x: scale, y: scale, z: scale },
    props: { parts },
  });
}

function spawnInFront(args: Record<string, unknown>) {
  const pose = latestPose();
  const spawn = world.landmarks.get("spawn");
  const fallback = !pose || Date.now() - pose.updatedAt > POSE_LIVE_MS;
  const originX = pose?.position.x ?? spawn?.position.x ?? 0;
  const originZ = pose?.position.z ?? spawn?.position.z ?? 0;
  const yaw = pose?.yaw ?? Math.PI;
  const fx = pose?.forward.x ?? -Math.sin(yaw);
  const fz = pose?.forward.z ?? -Math.cos(yaw);
  const distance = Number.isFinite(Number(args.distance)) ? Math.min(40, Math.max(1, Number(args.distance))) : 5.5;
  const x = originX + fx * distance;
  const z = originZ + fz * distance;
  const facePlayer = args.facePlayer !== false;
  const objectYaw = facePlayer ? yaw + Math.PI : yaw;
  const yOffset = Number.isFinite(Number(args.yOffset)) ? Number(args.yOffset) : 0;
  const scale = Number.isFinite(Number(args.scale)) ? Math.min(8, Math.max(0.1, Number(args.scale))) : 1;
  const name = String(args.name ?? "Spawned object").slice(0, 80);
  let object;
  if (Array.isArray(args.parts) || args.type === "dragon" || !args.type) {
    const parts = Array.isArray(args.parts) ? args.parts : dragonRecipe();
    object = spawnComposite({ name, x, z, yOffset, scale, parts, yaw: objectYaw });
  } else {
    const templateId = String(args.type);
    object = world.addObject({
      templateId,
      name,
      position: { x, y: groundAt(x, z) + yOffset, z },
      rotation: yawQuat(objectYaw),
      scale: { x: scale, y: scale, z: scale },
    });
  }
  return {
    id: object.id,
    name: object.name,
    position: object.position,
    usedFallbackSpawn: fallback,
    note: fallback ? "No client pose was connected, so the object was placed in front of the world spawn." : undefined,
  };
}

function broadcast(message: unknown, except?: LiveSocket): void {
  const data = JSON.stringify(message);
  for (const client of clients.values()) {
    if (client.socket !== except && client.socket.readyState === 1) client.socket.send(data);
  }
}

function presence() {
  return [...clients.values()].map((client) => ({
    id: client.id,
    role: client.role,
    name: client.name,
    position: client.position,
  }));
}

let lastPersistError: string | null = null;

async function persistOrThrow(): Promise<void> {
  try {
    library.saveActive();
    await persistPostgres();
    lastPersistError = null;
  } catch (error) {
    lastPersistError = error instanceof Error ? error.message : "database write failed";
    throw new Error("World save failed");
  }
}

async function requestClientCapture(camera: unknown): Promise<string | undefined> {
  const connected = [...clients.values()].filter((item) => item.socket.readyState === 1);
  const client = connected.find((item) => item.mode === "vr") ?? connected.find((item) => item.role !== "visitor") ?? connected[0];
  if (!client) return undefined;
  const requestId = `cap_${Date.now()}`;
  return await new Promise((resolve) => {
    const timer = setTimeout(() => {
      world.pendingCaptures.delete(requestId);
      resolve(undefined);
    }, 8000);
    world.pendingCaptures.set(requestId, (value) => {
      clearTimeout(timer);
      resolve(value.imageDataUrl);
    });
    client.socket.send(JSON.stringify({ type: "capture", requestId, camera }));
  });
}

async function handleMcp(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (!mcpToken()) {
    json(res, 503, { error: "mcp token unset" });
    return;
  }
  if (!mcpAuthorized(req)) {
    json(res, 401, { error: "unauthorized" });
    return;
  }
  if (req.method === "GET") {
    res.writeHead(200, {
      "content-type": "text/event-stream",
      "cache-control": "no-cache",
      connection: "keep-alive",
    });
    res.write(`event: message\ndata: ${JSON.stringify({ jsonrpc: "2.0", method: "notifications/ready" })}\n\n`);
    return;
  }
  if (req.method === "DELETE") {
    const session = req.headers["mcp-session-id"];
    if (typeof session === "string") sessions.delete(session);
    res.writeHead(204);
    res.end();
    return;
  }
  if (req.method !== "POST") {
    json(res, 405, { error: "method not allowed" });
    return;
  }
  const raw = await readBody(req);
  const message = JSON.parse(raw || "{}") as { jsonrpc?: string; id?: string | number; method?: string; params?: Record<string, unknown> };
  if (!message.method) {
    res.writeHead(202);
    res.end();
    return;
  }
  if (message.method === "notifications/initialized" || message.method?.startsWith("notifications/")) {
    res.writeHead(202);
    res.end();
    return;
  }
  const id = message.id ?? null;
  try {
    let result: unknown;
    if (message.method === "initialize") {
      const sessionId = `sess_${Math.random().toString(36).slice(2)}`;
      sessions.set(sessionId, { createdAt: Date.now() });
      res.setHeader("mcp-session-id", sessionId);
      result = mcpInitialize(typeof message.params?.protocolVersion === "string" ? message.params.protocolVersion : undefined);
    } else if (message.method === "tools/list") {
      result = { tools: MCP_TOOLS };
    } else if (message.method === "tools/call") {
      const name = String(message.params?.name ?? "");
      const args = (message.params?.arguments ?? {}) as Record<string, unknown>;
      await refreshWorldIfStale();
      await loadStoredPose();
      await loadBugReports();
      if (!library.activeId) library.migrate();
      result = await callTool(world, name, args, {
        teleport: (position) => broadcast({ type: "teleport", position, yaw: position.yaw }),
        capture: requestClientCapture,
        library,
        getPose: () => {
          const pose = latestPose();
          if (!pose) return null;
          return {
            worldId: ("worldId" in pose && pose.worldId && pose.worldId !== POSE_KEY ? pose.worldId : library.activeId),
            x: pose.position.x,
            y: pose.position.y,
            z: pose.position.z,
            yaw: pose.yaw,
            fx: pose.forward.x,
            fz: pose.forward.z,
            connected: Date.now() - pose.updatedAt < POSE_LIVE_MS,
            lastUpdated: new Date(pose.updatedAt).toISOString(),
            ageMs: Math.max(0, Date.now() - pose.updatedAt),
          };
        },
        spawnInFront: (args) => spawnInFront(args),
        spawnComposite: (args) => spawnComposite(args),
        getVrConfig: () => ({
          ...getVrControllerConfig(),
          available: listVrControllerActions(),
        }),
        listVrActions: () => listVrControllerActions(),
        setVrBinding: async (hand, input, action) => {
          const config = await setVrControllerBinding(hand, input, action, worldDb);
          broadcast({ type: "vr-controller-config", config });
          return config;
        },
        updateVrConfig: async (patch) => {
          const config = await patchVrControllerConfig(patch, worldDb);
          broadcast({ type: "vr-controller-config", config });
          return config;
        },
        resetVrConfig: async () => {
          const config = await resetVrControllerConfig(worldDb);
          broadcast({ type: "vr-controller-config", config });
          return config;
        },
        reportBug: async (args) => {
          await loadBugReports();
          await loadBugAuth();
          await refreshLiveSessionsFromPresence();
          const pendingWrite = requestBugReport({
            description: args.description,
            sessionId: args.sessionId,
            notify: (session, request) => {
              void saveSharedPending({ requestId: request.requestId, sessionId: session.sessionId, authSessionId: session.authSessionId || bugAuthFor(session.clientId || session.sessionId), description: request.description });
              const authSessionId = session.authSessionId || bugAuthFor(session.clientId || session.sessionId);
              for (const client of clients.values()) {
                if (authSessionId && client.authSessionId === authSessionId && (client.clientId === session.sessionId || client.id === session.sessionId)) {
                  client.socket.send(JSON.stringify({ type: "bug-report-request", requestId: request.requestId, description: request.description }));
                }
              }
            },
          });
          const started = Date.now();
          while (Date.now() - started < 20_000) {
            const shared = await loadSharedResponse();
            if (shared) {
              finishPendingBug(shared);
              await clearSharedPending();
              return shared;
            }
            const settled = await Promise.race([
              pendingWrite.then((report) => ({ report }), (error: unknown) => ({ error })),
              new Promise<{ wait: true }>((resolve) => setTimeout(() => resolve({ wait: true }), 250)),
            ]);
            if ("report" in settled) {
              await clearSharedPending();
              return settled.report;
            }
            if ("error" in settled) throw settled.error;
          }
          return await pendingWrite;
        },
        listBugReports: () => listBugReportSummaries(),
        getBugReport: (id) => {
          const report = getStoredReport(id);
          if (!report) throw new Error("Bug report not found");
          return report;
        },
      });
      await persistOrThrow();
    } else if (message.method === "ping") {
      result = {};
    } else {
      json(res, 200, { jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${message.method}` } });
      return;
    }
    json(res, 200, { jsonrpc: "2.0", id, result });
  } catch (error) {
    json(res, 200, {
      jsonrpc: "2.0",
      id,
      error: { code: -32000, message: error instanceof Error ? error.message : "tool error" },
    });
  }
}

async function requireSignedIn(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<boolean> {
  const identity = await getIdentity(req);
  if (!identity.verified) {
    json(res, 401, { error: "sign in required" });
    return false;
  }
  return true;
}

async function requireOwner(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<boolean> {
  if (bearerMatches(req)) return true;
  const identity = await getIdentity(req);
  const session = readSession(req);
  if (!identity.verified || !isConfiguredOwner(identity) || session?.sub !== identity.sub || session.role !== "builder") {
    json(res, 403, { error: "owner only" });
    return false;
  }
  return true;
}

function publicWorldState(state: ReturnType<typeof world.getState>, writer: boolean) {
  if (writer) return state;
  return { ...state, buildRequests: [] };
}

async function sessionCanWrite(req: IncomingMessage): Promise<boolean> {
  if (bearerMatches(req)) return true;
  const session = readSession(req);
  return Boolean(session && session.role !== "visitor");
}

// Public travel never opens a saved world or changes the live library.
const playScenes = new Map<string, ReturnType<WorldEngine["getState"]>>();

const NESTED_API_ALIASES: Record<string, string> = {
  "/api/play-preset": "/api/play/preset",
  "/api/worlds-travel": "/api/worlds/travel",
  "/api/worlds-open": "/api/worlds/open",
  "/api/worlds-close": "/api/worlds/close",
  "/api/worlds-rename": "/api/worlds/rename",
  "/api/worlds-duplicate": "/api/worlds/duplicate",
  "/api/worlds-delete": "/api/worlds/delete",
  "/api/worlds-preview": "/api/worlds/preview",
  "/api/worlds-thumbnail": "/api/worlds/thumbnail",
  "/api/worlds-updates": "/api/worlds/updates",
  "/api/objects-update": "/api/objects/update",
  "/api/objects-move": "/api/objects/move",
  "/api/objects-delete": "/api/objects/delete",
  "/api/objects-clone-exhibit": "/api/objects/clone-exhibit",
  "/api/terrain-sculpt": "/api/terrain/sculpt",
  "/api/terrain-paint": "/api/terrain/paint",
  "/api/physics-force": "/api/physics/force",
  "/api/physics-explode": "/api/physics/explode",
  "/api/physics-restore": "/api/physics/restore",
  "/api/snapshots-restore": "/api/snapshots/restore",
};

async function handleApi(req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> {
  url.pathname = NESTED_API_ALIASES[url.pathname] ?? url.pathname;
  if (url.pathname === "/api/version" && req.method === "GET") {
    json(res, 200, { version: APP_VERSION, schemaVersion: SCHEMA_VERSION, revision: world.revision, commit: appCommit(), persistError: lastPersistError ? "save failed" : null });
    return true;
  }
  if (url.pathname === "/api/vr-controller-config" && req.method === "GET") {
    await ensureVrControllerConfig(worldDb);
    if (usingPostgres()) await loadVrControllerConfig(worldDb);
    json(res, 200, getVrControllerConfig());
    return true;
  }
  if (url.pathname === "/api/play/preset" && req.method === "GET") {
    const preset = url.searchParams.get("destination");
    if (preset !== "starter-island" && preset !== "object-mall" && !(preset==="middle-earth" && island)) {
      json(res, 400, { error: "Unknown destination" });
      return true;
    }
    if (url.searchParams.get("saved")==="1") {
      if (!(await requireOwner(req,res))) return true;
      await refreshWorldIfStale();
      const card=library.destinationCard(preset);
      if (card) {
        json(res,200,publicWorldState(library.preview(card.id),false));
        return true;
      }
    }
    if (!playScenes.has(preset)) {
      const scene = new WorldEngine(createMemoryStore());
      scene.resetToPreset(preset);
      scene.worldId = "play-" + preset;
      scene.worldName = destinations[preset];
      scene.shareDesigns([]);
      playScenes.set(preset, scene.getState());
    }
    json(res, 200, playScenes.get(preset));
    return true;
  }
  if (url.pathname === "/api/world" && req.method === "GET") {
    await refreshWorldIfStale();
    const writer = await sessionCanWrite(req);
    json(res, 200, { ...publicWorldState(world.getState(), writer), waterPaths: world.waterPaths(), prefsHint: true, activeWorldId: library.activeId });
    return true;
  }
  if ((url.pathname === "/api/world/revision" || url.pathname === "/api/world/sync" || url.pathname === "/api/revision") && req.method === "GET") {
    await refreshWorldIfStale();
    const clientId = cleanClientId(url.searchParams.get("clientId") ?? "");
    const deviceId = cleanClientId(url.searchParams.get("deviceId") ?? "");
    const session = readSession(req);
    json(res, 200, {
      revision: world.revision,
      updatedAt: lastBlobStamp || world.getState().updatedAt,
      objectCount: world.objects.size,
      activeWorldId: library.activeId,
      peers: await listPresence(clientId, deviceId),
      vrControllerUpdatedAt: getVrControllerConfig().updatedAt,
      vrControllerConfig: getVrControllerConfig(),
      bugReport: session ? publicPendingBug(pendingBugRequest(session.id) ?? await loadSharedPending(session.id)) : null,
    });
    return true;
  }
  if (url.pathname === "/api/presence" && req.method === "GET") {
    const clientId = cleanClientId(url.searchParams.get("clientId") ?? "");
    const deviceId = cleanClientId(url.searchParams.get("deviceId") ?? "");
    json(res, 200, { peers: await listPresence(clientId, deviceId) });
    return true;
  }
  if (url.pathname === "/api/watch" && req.method === "GET") {
    const players = await listWatchPlayers();
    const session = cleanClientId(url.searchParams.get("session") ?? "");
    json(res, 200, {
      players,
      player: session ? players.find((peer) => peer.clientId === session) ?? null : null,
    });
    return true;
  }
  if (url.pathname === "/api/worlds" && req.method === "GET") {
    await refreshWorldIfStale();
    const writer = await requireWriter(req, res, json);
    if (!writer) return true;
    json(res, 200, { activeId: library.activeId, worlds: library.list() });
    return true;
  }
  if (url.pathname === "/api/pose" && req.method === "POST") {
    const raw = await readBody(req);
    if (raw.length > 2048) {
      json(res, 413, { error: "pose too large" });
      return true;
    }
    const body = JSON.parse(raw || "{}") as Record<string, unknown>;
    const clientId = cleanClientId(body.clientId);
    let session = readSession(req);
    if (!session) {
      session = createSession(res, "visitor", "local");
    }
    const rateKey = session.id || clientId || "pose";
    const now = Date.now();
    const last = poseWrites.get(rateKey) ?? 0;
    const minGap = body.mode === "vr" ? 33 : 200;
    if (now - last < minGap) {
      json(res, 429, { error: "slow down" });
      return true;
    }
    poseWrites.set(rateKey, now);
    const nested = body.position as Vec3 | undefined;
    const position = nested ?? {
      x: Number(body.x),
      y: Number(body.y),
      z: Number(body.z),
    };
    if (![position.x, position.y, position.z].every((value) => Number.isFinite(value) && Math.abs(value) < 100000)) {
      json(res, 400, { error: "pose required" });
      return true;
    }
    const yaw = typeof body.yaw === "number" && Number.isFinite(body.yaw) ? body.yaw : Math.PI;
    const forward = body.forward as { x?: number; z?: number } | undefined;
    const fx = Number.isFinite(Number(body.fx)) ? Number(body.fx) : Number.isFinite(forward?.x) ? Number(forward?.x) : -Math.sin(yaw);
    const fz = Number.isFinite(Number(body.fz)) ? Number(body.fz) : Number.isFinite(forward?.z) ? Number(forward?.z) : -Math.cos(yaw);
    const fy = Number.isFinite(Number(body.fy)) ? Number(body.fy) : 0;
    const pitch = Number.isFinite(Number(body.pitch)) ? Number(body.pitch) : Math.asin(Math.max(-1, Math.min(1, fy)));
    const length = Math.hypot(fx, fz) || 1;
    const mode = body.mode === "playing" || body.mode === "vr" ? body.mode : "building";
    const updatedAt = Date.now();
    const clientWorldId = typeof body.worldId === "string" && body.worldId ? body.worldId.slice(0, 80) : (library.activeId || POSE_KEY);
    await saveStoredPose({
      worldId: clientWorldId,
      x: position.x,
      y: position.y,
      z: position.z,
      yaw,
      fx: fx / length,
      fz: fz / length,
      mode,
      updatedAt,
    });
    const device = cleanLabel(body.device, "Desktop", 24);
    const sessionId = clientId || session.id;
    if (clientId && bindBugAuth(clientId, session.id)) void saveBugAuth(clientId, session.id);
    noteLiveSession({
      sessionId,
      clientId: sessionId,
      device,
      mode,
      worldId: typeof body.worldId === "string" ? body.worldId.slice(0, 80) : library.activeId,
      updatedAt,
      authSessionId: clientId ? bugAuthFor(clientId) || undefined : session.id,
    });
    if (clientId) {
      await savePresence({
        clientId,
        worldId: clientWorldId,
        name: cleanLabel(body.name, device, 40),
        device,
        deviceId: cleanClientId(body.deviceId),
        accent: accentFor(clientId, body.accent),
        x: position.x,
        y: position.y,
        z: position.z,
        yaw,
        fx: fx / length,
        fz: fz / length,
        fy,
        pitch,
        mode,
        updatedAt,
      });
    } else {
      await prunePresence(updatedAt);
    }
    json(res, 200, { ok: true, bugReport: publicPendingBug(pendingBugRequest(session.id) ?? await loadSharedPending(session.id)) });
    return true;
  }
  if (url.pathname === "/api/bug-report" && req.method === "POST") {
    try {
      const session = readSession(req);
      if (!session) {
        json(res, 401, { error: "session required" });
        return true;
      }
      const body = JSON.parse((await readBody(req)) || "{}") as BugReportInput;
      await loadBugReports();
      if (!pendingBugRequest(session.id) && typeof body.requestId === "string") {
        const shared = await loadSharedPending(session.id);
        if (shared) adoptPendingBug({ requestId: shared.requestId, sessionId: shared.sessionId, authSessionId: shared.authSessionId, description: shared.description });
      }
      const report = acceptBugReport(body, { version: APP_VERSION, commit: appCommit(), authSessionId: session.id });
      await saveBugReport(report);
      await saveSharedResponse(typeof body.requestId === "string" ? body.requestId : report.id, report);
      json(res, 200, { ok: true, id: report.id });
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : "bug report rejected" });
    }
    return true;
  }
  if ((url.pathname === "/api/worlds/updates" || (url.pathname.startsWith("/api/worlds/") && url.pathname.endsWith("/updates"))) && req.method === "GET") {
    await refreshWorldIfStale();
    const since = Number(url.searchParams.get("since") ?? "0");
    const writer = await sessionCanWrite(req);
    json(res, 200, {
      revision: world.revision,
      changed: world.revision > since,
      state: world.revision > since ? publicWorldState(world.getState(), writer) : undefined,
      waterPaths: world.revision > since ? world.waterPaths() : undefined,
    });
    return true;
  }
  if (url.pathname === "/api/worlds/preview" && req.method === "GET") {
    const writer = await requireWriter(req, res, json);
    if (!writer) return true;
    json(res, 200, publicWorldState(library.preview(url.searchParams.get("id") ?? library.activeId), true));
    return true;
  }
  if (url.pathname === "/api/grants" && (req.method === "GET" || req.method === "DELETE")) {
    const identity = await getIdentity(req);
    const session = readSession(req);
    if (!identity.verified || !isConfiguredOwner(identity) || session?.sub !== identity.sub || session.role !== "builder") {
      json(res, 403, { error: "owner only" });
      return true;
    }
    if (req.method === "GET") {
      json(res, 200, { grants: world.listGrants() });
      return true;
    }
    const body = JSON.parse((await readBody(req)) || "{}") as Record<string, unknown>;
    const revoked = world.revokeGrant(String(body.sub ?? url.searchParams.get("sub") ?? ""));
    await persistOrThrow();
    json(res, 200, { revoked });
    return true;
  }
  if (url.pathname === "/api/mcp-info" && req.method === "GET") {
    json(res, 200, {
      endpoint: "/mcp",
      transport: "streamable-http",
      auth: "bearer",
      tools: MCP_TOOLS.map((tool) => tool.name),
    });
    return true;
  }
  if (url.pathname === "/api/release-notes" && req.method === "GET") {
    const notes = await readFile("RELEASE_NOTES.md", "utf8").catch(() => "# Release Notes\n");
    json(res, 200, { markdown: notes });
    return true;
  }
  if (url.pathname === "/api/session" && req.method === "GET") {
    const identity = await getIdentity(req);
    const invite = url.searchParams.get("invite") ?? "";
    const sub = identity.verified ? identity.sub : "local";
    const ownerMatch = isConfiguredOwner(identity);
    const localDev = !publishedApp() && identity.verified && identity.simulated === true;
    const canRedeem = identity.verified || localDev;
    const invited = canRedeem && invite ? world.peekInvite(invite) : null;
    const role: SessionRole = canRedeem ? world.resolveRole(identity.verified ? identity.sub : "local", invited, identity.verified, ownerMatch) : "visitor";
    const session = createSession(res, role, identity.verified ? identity.sub : sub);
    const assigned = invited === "cobuilder" ? session.role === "cobuilder" : invited === "visitor" ? session.role === "visitor" : false;
    if (assigned && invite) world.consumeInvite(invite);
    json(res, 200, { role: session.role, canWrite: session.role !== "visitor" && canRedeem, owner: ownerMatch });
    return true;
  }
  if (url.pathname === "/api/invites" && (req.method === "POST" || req.method === "GET" || req.method === "DELETE")) {
    const identity = await getIdentity(req);
    const session = readSession(req);
    if (!identity.verified || !isConfiguredOwner(identity) || session?.sub !== identity.sub || session.role !== "builder") {
      json(res, 403, { error: "owner only" });
      return true;
    }
    if (req.method === "GET") {
      json(res, 200, { invites: world.listInvites() });
      return true;
    }
    const body = JSON.parse((await readBody(req)) || "{}") as Record<string, unknown>;
    if (req.method === "DELETE") {
      json(res, 200, { revoked: world.revokeInvite(String(body.token ?? url.searchParams.get("token") ?? "")) });
      return true;
    }
    const role = body.role === "cobuilder" ? "cobuilder" : "visitor";
    json(res, 200, world.createInvite(role));
    return true;
  }
  if (url.pathname === "/api/prefs" && req.method === "GET") {
    const identity = await getIdentity(req);
    const key = identity.verified ? identity.sub : "local";
    json(res, 200, world.prefs.get(key) ?? defaultCameraRig());
    return true;
  }
  if (req.method === "POST" && url.pathname.startsWith("/api/")) {
    const writer = await requireWriter(req, res, json);
    if (!writer) return true;
    await refreshWorldIfStale();
    const session = readSession(req);
    if (writer.sub !== "mcp" && session?.role === "cobuilder" && world.roleGrants.get(writer.sub) !== "cobuilder") {
      json(res, 403, { error: "co-builder access removed" });
      return true;
    }
    const libraryMutation = url.pathname === "/api/worlds"
      || url.pathname === "/api/worlds/travel"
      || url.pathname === "/api/worlds/open"
      || url.pathname === "/api/worlds/close"
      || url.pathname === "/api/worlds/rename"
      || url.pathname === "/api/worlds/duplicate"
      || url.pathname === "/api/worlds/delete";
    if (libraryMutation && !(await requireOwner(req, res))) return true;
    const body = JSON.parse((await readBody(req)) || "{}") as Record<string, unknown>;
    try {
      let result: unknown;
      if (url.pathname === "/api/objects") result = world.addObject(body as never);
      else if (url.pathname === "/api/objects/clone-exhibit") result = world.cloneMallExhibit(String(body.id ?? ""));
      else if (url.pathname === "/api/objects/update") result = world.updateObject(String(body.id), (body.patch ?? {}) as never);
      else if (url.pathname === "/api/objects/move") {
        if (body.worldId && body.worldId!==world.worldId) throw new Error("World changed during movement");
        result = world.moveObject(String(body.id), body.position as Vec3, body.rotation as never);
      }
      else if (url.pathname === "/api/objects/delete") result = world.deleteObject(String(body.id));
      else if (url.pathname === "/api/environment") result = world.setEnvironment(body);
      else if (url.pathname === "/api/terrain/sculpt") result = body.mode === "carve" || body.mode === "fill"
        ? world.carveTerrain({ x: Number(body.x), y: Number(body.y), z: Number(body.z), dx: Number(body.dx), dy: Number(body.dy), dz: Number(body.dz), amount: Number(body.amount ?? 1.1), fill: body.mode === "fill", precision:Number(body.precision??1) })
        : world.sculptTerrain(Number(body.x), Number(body.z), Number(body.radius ?? 6), Number(body.amount ?? 1.4), (body.mode as never) ?? "raise");
      else if (url.pathname === "/api/terrain/dent") result = world.deformGround(Number(body.x), Number(body.z), Number(body.mass), Number(body.speed), Number(body.footprint ?? 0.8));
      else if (url.pathname === "/api/terrain/paint") result = world.paintTerrain(Number(body.x), Number(body.z), Number(body.radius ?? 5), body.paint as never);
      else if (url.pathname === "/api/water") result = world.addWaterSource(Number(body.x), Number(body.z), Number(body.flow ?? 1));
      else if (url.pathname === "/api/build-requests") result = world.addBuildRequest(sanitizeText(body.text, 500), body.position as Vec3);
      else if (url.pathname === "/api/snapshots") {
        const stamp = new Date().toISOString().replace("T", " ").slice(0, 16);
        const name = sanitizeText(body.name ?? "", 80) || `Save ${stamp}`;
        result = world.createSnapshot(name, body.replace === true);
      }
      else if (url.pathname === "/api/snapshots/restore") result = library.restoreSnapshot(String(body.id),bearerMatches(req) || (session?.role==="builder" && isConfiguredOwner(await getIdentity(req))));
      else if (url.pathname === "/api/undo") result = world.undo();
      else if (url.pathname === "/api/redo") result = world.redo();
      else if (url.pathname === "/api/prefs") result = world.savePrefs(writer.sub, body.rig as CameraRig);
      else if (url.pathname === "/api/landmarks") result = world.addLandmark(sanitizeText(body.name ?? "Landmark", 80), body.position as Vec3);
      else if (url.pathname === "/api/physics/force") {
        if (body.worldId && body.worldId!==world.worldId) throw new Error("World changed during interaction");
        result = world.applyForce(String(body.objectId ?? ""), {
          force: Number(body.force ?? 12),
          kind: (body.kind as ForceKind) ?? "impact",
          direction: body.direction as Vec3 | undefined,
          point: body.point as Vec3 | undefined,
        });
      } else if (url.pathname === "/api/physics/explode") {
        if (body.worldId !== world.worldId) throw new Error("World changed during rocket flight");
        result = world.explode(body.point as Vec3,body.instances,String(body.direct ?? ""));
      }
      else if (url.pathname === "/api/physics/restore") result = world.restoreDestroyedObjects();
      else if (url.pathname === "/api/worlds") result = library.create(sanitizeText(body.name ?? "New World", 60), String(body.preset ?? "starter-island"));
      else if (url.pathname === "/api/worlds/travel") result = library.travel(body.destination as keyof typeof destinations,String(body.from ?? ""),body.carry as PortalGrip[]|undefined);
      else if (url.pathname === "/api/worlds/open") result = library.open(String(body.id ?? ""));
      else if (url.pathname === "/api/worlds/close") result = library.close(typeof body.thumbnail === "string" ? body.thumbnail : null);
      else if (url.pathname === "/api/worlds/rename") result = library.rename(String(body.id ?? ""), sanitizeText(body.name ?? "", 60));
      else if (url.pathname === "/api/worlds/duplicate") result = library.duplicate(String(body.id ?? ""));
      else if (url.pathname === "/api/worlds/delete") result = library.delete(String(body.id ?? ""));
      else if (url.pathname === "/api/worlds/thumbnail") result = library.saveActive(typeof body.thumbnail === "string" ? body.thumbnail : null);
      else return false;
      await persistOrThrow();
      json(res, 200, result);
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : "bad request";
      const failed = message.startsWith("World save failed");
      json(res, failed ? 500 : 400, { error: failed ? "server error" : message });
      return true;
    }
  }
  if (url.pathname === "/api/snapshots" && req.method === "GET") {
    const writer = await sessionCanWrite(req);
    if (!writer) {
      json(res, 200, { snapshots: [] });
      return true;
    }
    json(res, 200, { snapshots: world.listSnapshots() });
    return true;
  }
  return false;
}

export function attachSockets(server: import("node:http").Server, WebSocketServer: new (options: { server: import("node:http").Server; path: string; maxPayload: number }) => SocketServer): void {
  const wss = new WebSocketServer({ server, path: "/ws", maxPayload: 8_192 });
  wss.on("connection", (socket, req) => {
    const url = new URL(req.url ?? "/ws", "http://localhost");
    const session = readSession(req);
    const role = session?.role ?? "visitor";
    let windowStart = Date.now();
    let windowCount = 0;
    const info: ClientInfo = {
      id: `user_${Math.random().toString(36).slice(2, 8)}`,
      role,
      name: url.searchParams.get("name") ?? (role === "visitor" ? "Visitor" : "Builder"),
      position: { x: 0, y: 0, z: 8 },
      yaw: Math.PI,
      forward: { x: 0, z: 1 },
      worldId: library.activeId,
      mode: "building",
      clientId: "",
      device: role === "visitor" ? "Quest 3" : "Desktop",
      updatedAt: Date.now(),
      authSessionId: session?.id ?? "",
      socket,
    };
    clients.set(socket, info);
    socket.send(JSON.stringify({ type: "hello", id: info.id, role, state: publicWorldState(world.getState(), role !== "visitor"), waterPaths: world.waterPaths(), presence: presence(), vrControllerConfig: getVrControllerConfig() }));
    broadcast({ type: "presence", presence: presence() }, socket);
    socket.on("message", (raw) => {
      try {
        const now = Date.now();
        if (now - windowStart > 1000) {
          windowStart = now;
          windowCount = 0;
        }
        windowCount += 1;
        if (windowCount > 30) return;
        const text = String(raw);
        if (text.length > 8_192) return;
        const message = JSON.parse(text) as Record<string, unknown>;
        if (message.type === "pose" && message.position) {
          const position = message.position as Vec3;
          if (![position.x, position.y, position.z].every((value) => Number.isFinite(value))) return;
          info.position = position;
          if (typeof message.yaw === "number" && Number.isFinite(message.yaw)) info.yaw = message.yaw;
          const forward = message.forward as { x?: number; z?: number } | undefined;
          if (forward && Number.isFinite(forward.x) && Number.isFinite(forward.z)) {
            const length = Math.hypot(Number(forward.x), Number(forward.z)) || 1;
            info.forward = { x: Number(forward.x) / length, z: Number(forward.z) / length };
          }
          if (typeof message.worldId === "string") info.worldId = message.worldId.slice(0, 80);
          if (message.mode === "playing" || message.mode === "building" || message.mode === "vr") info.mode = message.mode;
          const clientId = cleanClientId(message.clientId);
          if (clientId) info.clientId = clientId;
          if (typeof message.device === "string") info.device = message.device.slice(0, 24);
          info.updatedAt = Date.now();
          if (info.clientId && session?.id && bindBugAuth(info.clientId, session.id)) void saveBugAuth(info.clientId, session.id);
          noteLiveSession({
            sessionId: info.clientId || info.id,
            clientId: info.clientId || info.id,
            device: info.device,
            mode: info.mode,
            worldId: info.worldId,
            updatedAt: info.updatedAt,
            authSessionId: session?.id,
          });
          void saveStoredPose({
            worldId: info.worldId || library.activeId || "starter-island",
            x: info.position.x,
            y: info.position.y,
            z: info.position.z,
            yaw: info.yaw,
            fx: info.forward.x,
            fz: info.forward.z,
            mode: info.mode,
            updatedAt: info.updatedAt,
          });
          if (info.clientId) {
            const fy = Number.isFinite(Number(message.fy)) ? Number(message.fy) : 0;
            const pitch = Number.isFinite(Number(message.pitch)) ? Number(message.pitch) : Math.asin(Math.max(-1, Math.min(1, fy)));
            void savePresence({
              clientId: info.clientId,
              worldId: info.worldId || library.activeId || "active",
              name: info.name,
              device: info.device,
              deviceId: cleanClientId(message.deviceId),
              accent: accentFor(info.clientId, message.accent),
              x: info.position.x,
              y: info.position.y,
              z: info.position.z,
              yaw: info.yaw,
              fx: info.forward.x,
              fz: info.forward.z,
              fy,
              pitch,
              mode: info.mode,
              updatedAt: info.updatedAt,
            });
          }
          broadcast({ type: "presence", presence: presence() }, socket);
        }
        if (message.type === "capture-result" && typeof message.requestId === "string") {
          world.pendingCaptures.get(message.requestId)?.({
            requestId: message.requestId,
            imageDataUrl: typeof message.imageDataUrl === "string" ? message.imageDataUrl : undefined,
          });
          world.pendingCaptures.delete(message.requestId);
        }
        if (role !== "visitor" && message.type === "mutate") {
          // Client mutations go through REST; pose/presence stay on the socket.
        }
      } catch {
        // ignore malformed presence packets
      }
    });
    socket.on("close", () => {
      clients.delete(socket);
      broadcast({ type: "presence", presence: presence() });
    });
  });
}

async function ensureCookieSecret(): Promise<void> {
  if (cookieReady || !publishedApp()) {
    cookieReady = true;
    return;
  }
  await sql(`create table if not exists world_blob (id text primary key, payload text not null, updated_at timestamptz not null default now())`);
  const rows = await sql<{ payload: string }>("select payload from world_blob where id = $1", ["cookie"]);
  if (rows[0]?.payload) {
    setCookieSecret(rows[0].payload);
    cookieReady = true;
    return;
  }
  const secret = randomBytes(32).toString("hex");
  await sql(
    "insert into world_blob(id, payload, updated_at) values ($1, $2, now()) on conflict (id) do nothing",
    ["cookie", secret],
  );
  const saved = await sql<{ payload: string }>("select payload from world_blob where id = $1", ["cookie"]);
  setCookieSecret(saved[0]?.payload ?? secret);
  cookieReady = true;
}

export async function ensureRuntime(): Promise<void> {
  runtimePhase = "store";
  await ensureStore();
  if (!usingPostgres()) {
    await refreshWorldIfStale();
    await loadStoredPose();
    await loadBugReports();
    return;
  }
  runtimePhase = "cookie";
  await ensureCookieSecret();
  runtimePhase = "hydrate";
  await refreshWorldIfStale();
  runtimePhase = "pose";
  try {
    await loadStoredPose();
  } catch (error) {
    console.error("[hydrate] pose load failed", error);
  }
  try {
    await loadVrControllerConfig(worldDb);
  } catch (error) {
    console.error("[hydrate] controller config load failed", error);
  }
  try {
    await loadBugReports();
  } catch (error) {
    console.error("[hydrate] bug report load failed", error);
  }
}

export async function handleHealth(res: ServerResponse): Promise<void> {
  try {
    await ensureRuntime();
    json(res, 200, { ok: true, version: APP_VERSION });
  } catch (error) {
    const err = error as { code?: unknown; name?: unknown };
    json(res, 503, {
      ok: false,
      version: APP_VERSION,
      phase: runtimePhase,
      code: typeof err.code === "string" || typeof err.code === "number" ? String(err.code) : undefined,
      name: typeof err.name === "string" ? err.name : "Error",
    });
  }
}

export async function handleAppRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
  if (!url.pathname.startsWith("/api") && url.pathname !== "/mcp") url.pathname = `/api${url.pathname.startsWith("/") ? "" : "/"}${url.pathname}`;
  if (url.pathname === "/api/health" && req.method === "GET") {
    await handleHealth(res);
    return;
  }
  await ensureRuntime();
  if (!island) {
    try {
      await ensureIsland();
      if (library) {
        const migrated=library.openDefaultWorld();
        if (library.activeId) library.saveActive();
        if (migrated) await persistPostgres();
      }
    } catch (error) {
      console.warn("Middle-earth unavailable", error);
    }
  }
  if (url.pathname === "/mcp" || url.pathname === "/api/mcp") {
    await handleMcp(req, res);
    return;
  }
  if (await handleApi(req, res, url)) return;
  json(res, 404, { error: "not found" });
}
