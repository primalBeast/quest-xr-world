import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { getIdentity } from "../../cursor/identity.ts";

export type SessionRole = "builder" | "visitor" | "cobuilder";

export interface AppSession {
  id: string;
  role: SessionRole;
  sub: string;
}

const sessions = new Map<string, AppSession>();
const cookieSecret = randomBytes(32);

export function publishedApp(): boolean {
  return (process.env.CURSOR_APP_ID?.trim() ?? "") !== "";
}

export function mcpToken(): string {
  return process.env.MCP_BEARER_TOKEN?.trim() ?? "";
}

export function bearerMatches(req: IncomingMessage): boolean {
  const token = mcpToken();
  if (!token) return false;
  const header = String(req.headers.authorization ?? "");
  const expected = `Bearer ${token}`;
  const a = Buffer.from(header);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function mcpAuthorized(req: IncomingMessage): boolean {
  if (mcpToken()) return bearerMatches(req);
  return !publishedApp();
}

function sign(value: string): string {
  return createHmac("sha256", cookieSecret).update(value).digest("hex");
}

function safeDecode(value: string): string | null {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

export function parseCookies(req: IncomingMessage): Record<string, string> {
  const header = String(req.headers.cookie ?? "");
  const out: Record<string, string> = {};
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx < 0) continue;
    const key = part.slice(0, idx).trim();
    const decoded = safeDecode(part.slice(idx + 1).trim());
    if (!key || decoded == null) continue;
    out[key] = decoded;
  }
  return out;
}

export function readSession(req: IncomingMessage): AppSession | null {
  const raw = parseCookies(req).qxr_session;
  if (!raw) return null;
  const [id, mac] = raw.split(".");
  if (!id || !mac) return null;
  const expected = sign(id);
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return sessions.get(id) ?? null;
}

export function createSession(res: ServerResponse, role: SessionRole, sub: string): AppSession {
  const id = randomBytes(16).toString("hex");
  const session = { id, role, sub };
  sessions.set(id, session);
  const secure = publishedApp() ? "; Secure" : "";
  res.setHeader("set-cookie", `qxr_session=${id}.${sign(id)}; HttpOnly; SameSite=Lax; Path=/${secure}`);
  return session;
}

export async function requireWriter(
  req: IncomingMessage,
  res: ServerResponse,
  json: (res: ServerResponse, status: number, body: unknown) => void,
): Promise<{ sub: string } | null> {
  if (bearerMatches(req)) return { sub: "mcp" };
  const identity = await getIdentity(req);
  if (!identity.verified) {
    json(res, 401, { error: "unauthorized" });
    return null;
  }
  const session = readSession(req);
  if (!session || session.sub !== identity.sub || session.role === "visitor") {
    json(res, 403, { error: "visitor sessions are read-only" });
    return null;
  }
  return { sub: identity.sub };
}

export function sanitizeText(value: unknown, max = 500): string {
  return String(value ?? "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/[<>]/g, "")
    .trim()
    .slice(0, max);
}

export function clamp(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}
