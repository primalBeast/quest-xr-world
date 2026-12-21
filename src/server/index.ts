import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { extname, join } from "node:path";
import { WebSocketServer, type WebSocket } from "ws";
import { createServer as createViteServer } from "vite";
import { APP_VERSION, SCHEMA_VERSION } from "../shared/version.ts";
import { defaultCameraRig, type CameraRig, type Vec3 } from "../shared/schema.ts";
import { openSqlite } from "./sqlite.ts";
import { openWorld, type WorldEngine } from "./world.ts";
import { WorldLibrary } from "./library.ts";
import { callTool, MCP_TOOLS, mcpInitialize } from "./mcp.ts";
import { sql, usingPostgres } from "./pg.ts";
import { getIdentity } from "../../cursor/identity.ts";
import {
  createSession,
  mcpAuthorized,
  publishedApp,
  readSession,
  requireWriter,
  sanitizeText,
  type SessionRole,
} from "./auth.ts";

const PORT = Number(process.env.PORT ?? 3000);
const HOST = process.env.HOST ?? "0.0.0.0";
const isProd = process.env.NODE_ENV === "production";
const sqlitePath = process.env.WORLD_SQLITE_PATH ?? (usingPostgres() ? ":memory:" : "data/world.sqlite");

type ClientInfo = {
  id: string;
  role: "builder" | "visitor" | "cobuilder";
  name: string;
  position: Vec3;
  socket: WebSocket;
};

const db = openSqlite(sqlitePath);
const world = openWorld(db);
const library = new WorldLibrary(db, world);
if (!usingPostgres()) library.migrate();
const clients = new Map<WebSocket, ClientInfo>();
const sessions = new Map<string, { createdAt: number }>();

async function hydrateFromPostgres(): Promise<void> {
  if (!usingPostgres()) return;
  await sql(`create table if not exists world_blob (id text primary key, payload text not null, updated_at timestamptz not null default now())`);
  const rows = await sql<{ payload: string }>("select payload from world_blob where id = $1", ["main"]);
  if (rows[0]?.payload) {
    world.restoreFromState(JSON.parse(rows[0].payload));
  }
  const access = await sql<{ payload: string }>("select payload from world_blob where id = $1", ["access"]);
  if (access[0]?.payload) {
    const parsed = JSON.parse(access[0].payload) as { ownerSub?: string; roleGrants?: Array<[string, "builder" | "visitor" | "cobuilder"]> };
    world.ownerSub = parsed.ownerSub ?? world.ownerSub;
    for (const [sub, role] of parsed.roleGrants ?? []) world.roleGrants.set(sub, role);
  }
  const catalog = await sql<{ payload: string }>("select payload from world_blob where id = $1", ["catalog"]);
  if (catalog[0]?.payload) library.importCatalog(JSON.parse(catalog[0].payload));
  else {
    library.migrate();
    library.saveActive();
  }
  world.ensureIslandPreset();
  world.repairStarterIsland();
  library.saveActive();
  await persistPostgres();
}

async function persistPostgres(): Promise<void> {
  if (!usingPostgres()) return;
  const payload = JSON.stringify(world.getState());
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
}

function json(res: ServerResponse, status: number, body: unknown): void {
  const data = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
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

function broadcast(message: unknown, except?: WebSocket): void {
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

world.onChange((event) => {
  broadcast({ type: event.type, payload: event.payload, revision: world.revision, state: event.type === "world" ? world.getState() : undefined });
});

async function persistOrThrow(): Promise<void> {
  try {
    library.saveActive();
    await persistPostgres();
    lastPersistError = null;
  } catch (error) {
    lastPersistError = error instanceof Error ? error.message : "database write failed";
    throw new Error(`World save failed: ${lastPersistError}`);
  }
}

async function requestClientCapture(camera: unknown): Promise<string | undefined> {
  const client = [...clients.values()].find((item) => item.role !== "visitor");
  if (!client) return undefined;
  const requestId = `cap_${Date.now()}`;
  return await new Promise((resolve) => {
    const timer = setTimeout(() => {
      world.pendingCaptures.delete(requestId);
      resolve(undefined);
    }, 2500);
    world.pendingCaptures.set(requestId, (value) => {
      clearTimeout(timer);
      resolve(value.imageDataUrl);
    });
    client.socket.send(JSON.stringify({ type: "capture", requestId, camera }));
  });
}

async function handleMcp(req: IncomingMessage, res: ServerResponse): Promise<void> {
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
      result = await callTool(world, name, args, {
        teleport: (position) => broadcast({ type: "teleport", position }),
        capture: requestClientCapture,
        library,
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

async function handleApi(req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> {
  if (url.pathname === "/api/version" && req.method === "GET") {
    json(res, 200, { version: APP_VERSION, schemaVersion: SCHEMA_VERSION, revision: world.revision, persistError: lastPersistError });
    return true;
  }
  if (url.pathname === "/api/world" && req.method === "GET") {
    json(res, 200, { ...world.getState(), waterPaths: world.waterPaths(), prefsHint: true, activeWorldId: library.activeId });
    return true;
  }
  if (url.pathname === "/api/worlds" && req.method === "GET") {
    json(res, 200, { activeId: library.activeId, worlds: library.list() });
    return true;
  }
  if (url.pathname === "/api/worlds/preview" && req.method === "GET") {
    json(res, 200, library.preview(url.searchParams.get("id") ?? library.activeId));
    return true;
  }
  if (url.pathname === "/api/mcp-info" && req.method === "GET") {
    json(res, 200, {
      endpoint: "/mcp",
      transport: "streamable-http",
      auth: process.env.MCP_BEARER_TOKEN ? "bearer" : "open-local",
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
    const invited = invite ? world.consumeInvite(invite) : null;
    const existing = readSession(req);
    const sub = identity.verified ? identity.sub : "local";
    const role: SessionRole = identity.verified || sub === "local" ? world.resolveRole(sub, invited) : "visitor";
    const session = createSession(res, role, sub);
    json(res, 200, { role: session.role, canWrite: session.role !== "visitor" && identity.verified });
    return true;
  }
  if (url.pathname === "/api/invites" && req.method === "POST") {
    const writer = await requireWriter(req, res, json);
    if (!writer) return true;
    const body = JSON.parse((await readBody(req)) || "{}") as Record<string, unknown>;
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
    const body = JSON.parse((await readBody(req)) || "{}") as Record<string, unknown>;
    try {
      let result: unknown;
      if (url.pathname === "/api/objects") result = world.addObject(body as never);
      else if (url.pathname === "/api/objects/update") result = world.updateObject(String(body.id), (body.patch ?? {}) as never);
      else if (url.pathname === "/api/objects/move") result = world.moveObject(String(body.id), body.position as Vec3, body.rotation as never);
      else if (url.pathname === "/api/objects/delete") result = world.deleteObject(String(body.id));
      else if (url.pathname === "/api/environment") result = world.setEnvironment(body);
      else if (url.pathname === "/api/terrain/sculpt") result = world.sculptTerrain(Number(body.x), Number(body.z), Number(body.radius ?? 6), Number(body.amount ?? 1.4), (body.mode as never) ?? "raise");
      else if (url.pathname === "/api/terrain/paint") result = world.paintTerrain(Number(body.x), Number(body.z), Number(body.radius ?? 5), body.paint as never);
      else if (url.pathname === "/api/water") result = world.addWaterSource(Number(body.x), Number(body.z), Number(body.flow ?? 1));
      else if (url.pathname === "/api/build-requests") result = world.addBuildRequest(sanitizeText(body.text, 500), body.position as Vec3);
      else if (url.pathname === "/api/snapshots") result = world.createSnapshot(sanitizeText(body.name ?? "snapshot", 80) || "snapshot");
      else if (url.pathname === "/api/snapshots/restore") result = world.restoreSnapshot(String(body.id));
      else if (url.pathname === "/api/undo") result = world.undo();
      else if (url.pathname === "/api/redo") result = world.redo();
      else if (url.pathname === "/api/prefs") result = world.savePrefs(writer.sub, body.rig as CameraRig);
      else if (url.pathname === "/api/landmarks") result = world.addLandmark(sanitizeText(body.name ?? "Landmark", 80), body.position as Vec3);
      else if (url.pathname === "/api/worlds") result = library.create(sanitizeText(body.name ?? "New World", 60), String(body.preset ?? "starter-island"));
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
      json(res, message.startsWith("World save failed") ? 500 : 400, { error: message });
      return true;
    }
  }
  if (url.pathname === "/api/snapshots" && req.method === "GET") {
    json(res, 200, { snapshots: world.listSnapshots() });
    return true;
  }
  return false;
}

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
};

async function serveStatic(url: URL, res: ServerResponse): Promise<void> {
  const file = url.pathname === "/" ? "/index.html" : url.pathname;
  const path = join("dist", file);
  if (!existsSync(path)) {
    const fallback = join("dist", "index.html");
    const html = await readFile(fallback);
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end(html);
    return;
  }
  const data = await readFile(path);
  res.writeHead(200, { "content-type": MIME[extname(path)] ?? "application/octet-stream" });
  res.end(data);
}

async function main(): Promise<void> {
  try {
    await hydrateFromPostgres();
  } catch (error) {
    if (publishedApp()) throw error;
    console.error("postgres hydrate skipped", error instanceof Error ? error.message : error);
  }

  const vite = isProd
    ? null
    : await createViteServer({
        server: { middlewareMode: true },
        appType: "spa",
      });

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
      if (url.pathname === "/mcp") {
        await handleMcp(req, res);
        return;
      }
      if (await handleApi(req, res, url)) return;
      if (vite) {
        vite.middlewares(req, res, () => {
          res.writeHead(404);
          res.end("not found");
        });
        return;
      }
      await serveStatic(url, res);
    } catch (error) {
      json(res, 500, { error: error instanceof Error ? error.message : "server error" });
    }
  });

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
      socket,
    };
    clients.set(socket, info);
    socket.send(JSON.stringify({ type: "hello", id: info.id, role, state: world.getState(), waterPaths: world.waterPaths(), presence: presence() }));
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
          broadcast({ type: "presence", presence: presence() }, socket);
        }
        if (role !== "visitor" && message.type === "capture-result" && typeof message.requestId === "string") {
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

  server.listen(PORT, HOST, () => {
    console.log(`Quest 3 XR World ${APP_VERSION} listening on http://${HOST}:${PORT}`);
  });
}

void main();
