import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { getIdentity } from "../../cursor/identity.ts";

export type SessionRole = "builder" | "visitor" | "cobuilder";

export interface AppSession {
  id: string;
  role: SessionRole;
  sub: string;
}

const sessions = new Map<string, AppSession & { createdAt: number }>();
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const SESSION_MAX = 200;

function pruneSessions(): void {
  const now = Date.now();
  for (const [id, session] of sessions) {
    if (now - session.createdAt > SESSION_TTL_MS) sessions.delete(id);
  }
  while (sessions.size > SESSION_MAX) {
    const oldest = sessions.keys().next().value;
    if (!oldest) break;
    sessions.delete(oldest);
  }
}
let runtimeCookieSecret = "";

export function setCookieSecret(secret: string): void {
  if (secret.trim()) runtimeCookieSecret = secret.trim();
}

function cookieSecret(): string {
  const token = process.env.MCP_BEARER_TOKEN?.trim() ?? "";
  if (token) return token;
  if (runtimeCookieSecret) return runtimeCookieSecret;
  if (!publishedApp()) return "local-dev-cookie";
  throw new Error("Session secret is not ready");
}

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
  if (!mcpToken()) return false;
  return bearerMatches(req);
}

export function configuredOwnerEmail(): string {
  return (process.env.OWNER_EMAIL?.trim() || "bradleyjarthur@gmail.com").toLowerCase();
}

export function configuredOwnerSub(): string {
  return process.env.OWNER_SUB?.trim() ?? "";
}

export function isConfiguredOwner(identity: { verified: boolean; sub?: string; email?: string; simulated?: boolean }): boolean {
  if (!identity.verified || !identity.sub) return false;
  const ownerSub = configuredOwnerSub();
  if (ownerSub && identity.sub === ownerSub) return true;
  const email = (identity.email ?? "").trim().toLowerCase();
  if (email && email === configuredOwnerEmail()) return true;
  return !publishedApp() && identity.simulated === true && identity.sub === "user:dev";
}

export function developmentMode(): boolean {
  return process.env.NODE_ENV === "development";
}

function sign(value: string): string {
  return createHmac("sha256", cookieSecret()).update(value).digest("hex");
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
  const split = raw.lastIndexOf(".");
  if (split < 1) return null;
  const body = raw.slice(0, split);
  const mac = raw.slice(split + 1);
  const expected = sign(body);
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as AppSession & { exp: number };
    if (!parsed.id || !parsed.sub || !parsed.role || parsed.exp < Date.now()) return null;
    return { id: parsed.id, role: parsed.role, sub: parsed.sub };
  } catch {
    return null;
  }
}

export function createSession(res: ServerResponse, role: SessionRole, sub: string): AppSession {
  const id = randomBytes(16).toString("hex");
  pruneSessions();
  const session = { id, role, sub, createdAt: Date.now() };
  sessions.set(id, session);
  pruneSessions();
  const body = Buffer.from(JSON.stringify({ id, role, sub, exp: Date.now() + SESSION_TTL_MS })).toString("base64url");
  const secure = publishedApp() ? "; Secure" : "";
  res.setHeader("set-cookie", `qxr_session=${body}.${sign(body)}; HttpOnly; SameSite=Lax; Path=/${secure}`);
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
