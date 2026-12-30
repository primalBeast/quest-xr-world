import { randomBytes } from "node:crypto";
import {
  BUG_REPORT_LIVE_MS,
  BUG_REPORT_TIMEOUT_MS,
  bugReportSummary,
  publicBugReport,
  sanitizeBugReport,
  type BugReportInput,
  type StoredBugReport,
} from "../shared/bugReport.ts";

export type LiveSession = {
  sessionId: string;
  clientId: string;
  device: string;
  mode: string;
  worldId: string;
  updatedAt: number;
};

type Pending = {
  requestId: string;
  sessionId: string;
  description: string;
  resolve: (report: StoredBugReport) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
};

const sessions = new Map<string, LiveSession>();
const reports = new Map<string, StoredBugReport>();
let pending: Pending | null = null;
let loaded = false;

export function bugReportTimeoutMs(): number {
  const raw = Number(process.env.BUG_REPORT_TIMEOUT_MS);
  return Number.isFinite(raw) && raw >= 200 ? raw : BUG_REPORT_TIMEOUT_MS;
}

export function noteLiveSession(session: LiveSession): void {
  if (!session.sessionId) return;
  sessions.set(session.sessionId, session);
}

export function liveSessions(now = Date.now()): LiveSession[] {
  return [...sessions.values()]
    .filter((session) => now - session.updatedAt < BUG_REPORT_LIVE_MS)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export function pickLiveSession(sessionId?: string, now = Date.now()): LiveSession | null {
  const live = liveSessions(now);
  if (sessionId) return live.find((session) => session.sessionId === sessionId || session.clientId === sessionId) ?? null;
  return live[0] ?? null;
}

export function pendingBugRequest(sessionId: string): { requestId: string; description: string } | null {
  if (!pending) return null;
  if (pending.sessionId !== sessionId) return null;
  return { requestId: pending.requestId, description: pending.description };
}

export function rememberReports(saved: StoredBugReport[]): void {
  for (const report of saved) {
    if (report?.id) reports.set(report.id, report);
  }
  loaded = true;
}

export function reportsLoaded(): boolean {
  return loaded;
}

export function listStoredReports(): StoredBugReport[] {
  return [...reports.values()].sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}

export function getStoredReport(id: string): StoredBugReport | null {
  return reports.get(id) ?? null;
}

export function acceptBugReport(input: BugReportInput, stamp: { version: string; commit: string }): StoredBugReport {
  if (!pending) throw new Error("No bug report is waiting for this session");
  const requestId = typeof input.requestId === "string" ? input.requestId : "";
  if (requestId !== pending.requestId) throw new Error("Bug report request does not match");
  const sessionId = typeof input.sessionId === "string" ? input.sessionId : "";
  if (sessionId && sessionId !== pending.sessionId) throw new Error("Bug report session does not match");
  const report = sanitizeBugReport({ ...input, description: input.description || pending.description, sessionId: pending.sessionId }, {
    sessionId: pending.sessionId,
    version: stamp.version,
    commit: stamp.commit,
  });
  report.id = `bug_${Date.now().toString(36)}_${randomBytes(3).toString("hex")}`;
  report.timestamp = new Date().toISOString();
  report.version = stamp.version;
  report.commit = stamp.commit;
  reports.set(report.id, report);
  const current = pending;
  pending = null;
  clearTimeout(current.timer);
  current.resolve(report);
  return report;
}

export async function requestBugReport(options: {
  description?: string;
  sessionId?: string;
  notify?: (session: LiveSession, request: { requestId: string; description: string }) => void;
}): Promise<StoredBugReport> {
  const session = pickLiveSession(options.sessionId);
  if (!session) {
    throw new Error(options.sessionId ? "No live session is connected for that session id" : "No live session is connected");
  }
  if (pending) throw new Error("A bug report is already in progress");
  const description = typeof options.description === "string" ? options.description.replace(/\s+/g, " ").trim().slice(0, 280) : "";
  const requestId = `bugreq_${Date.now().toString(36)}_${randomBytes(3).toString("hex")}`;
  const report = await new Promise<StoredBugReport>((resolve, reject) => {
    const timer = setTimeout(() => {
      if (pending?.requestId === requestId) pending = null;
      reject(new Error("The live session did not return a bug report within 10 seconds"));
    }, bugReportTimeoutMs());
    pending = { requestId, sessionId: session.sessionId, description, resolve, reject, timer };
    options.notify?.(session, { requestId, description });
  });
  return report;
}

export function listBugReportSummaries() {
  return { count: reports.size, reports: listStoredReports().map(bugReportSummary) };
}

export function readBugReport(id: string) {
  const report = getStoredReport(id);
  if (!report) throw new Error("Bug report not found");
  return report;
}

export function publicStoredReport(report: StoredBugReport) {
  return publicBugReport(report);
}

export function resetBugReportsForTests(): void {
  sessions.clear();
  reports.clear();
  if (pending) clearTimeout(pending.timer);
  pending = null;
  loaded = false;
}
