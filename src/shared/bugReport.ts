export const BUG_REPORT_TIMEOUT_MS = 20_000;
export const BUG_REPORT_LIVE_MS = 15_000;
export const BUG_NEARBY_METERS = 50;
export const BUG_CONSOLE_LIMIT = 20;
export const BUG_SCREENSHOT_MAX_CHARS = 1_400_000;

export type BugConsoleEntry = {
  level: "error" | "warn";
  message: string;
  at: string;
};

export type BugNearby = {
  id: string;
  name: string;
  kind: string;
  x: number;
  y: number;
  z: number;
  distance: number;
};

export type BugPose = {
  x: number;
  y: number;
  z: number;
  qx?: number;
  qy?: number;
  qz?: number;
  qw?: number;
};

export type BugReportInput = {
  requestId?: string;
  sessionId?: string;
  description?: string;
  worldId?: string;
  worldName?: string;
  position?: { x?: number; y?: number; z?: number };
  yaw?: number;
  pitch?: number;
  nearestLandmark?: { id?: string; name?: string; distance?: number } | null;
  timeOfDay?: number;
  clock?: string;
  weather?: string;
  device?: string;
  mode?: string;
  vr?: {
    presenting?: boolean;
    headset?: BugPose | null;
    leftController?: BugPose | null;
    rightController?: BugPose | null;
  } | null;
  fps?: number;
  frameMs?: number;
  drawCalls?: number;
  triangles?: number;
  version?: string;
  commit?: string;
  ui?: Record<string, unknown>;
  nearby?: BugNearby[];
  console?: BugConsoleEntry[];
  imageDataUrl?: string;
  capturedAt?: string;
};

export type StoredBugReport = {
  id: string;
  timestamp: string;
  sessionId: string;
  description: string;
  worldId: string;
  worldName: string;
  position: { x: number; y: number; z: number };
  yaw: number;
  pitch: number;
  nearestLandmark: { id: string; name: string; distance: number } | null;
  timeOfDay: number | null;
  clock: string;
  weather: string;
  device: string;
  mode: string;
  vr: BugReportInput["vr"];
  fps: number | null;
  frameMs: number | null;
  drawCalls: number | null;
  triangles: number | null;
  version: string;
  commit: string;
  ui: Record<string, unknown>;
  nearby: BugNearby[];
  console: BugConsoleEntry[];
  screenshotJpeg: string | null;
  screenshotWidth: number | null;
};

function text(value: unknown, max: number): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function pose(value: unknown): BugPose | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Record<string, unknown>;
  const x = num(item.x);
  const y = num(item.y);
  const z = num(item.z);
  if (x == null || y == null || z == null) return null;
  const out: BugPose = { x, y, z };
  for (const key of ["qx", "qy", "qz", "qw"] as const) {
    const part = num(item[key]);
    if (part != null) out[key] = part;
  }
  return out;
}

export function jpegFromDataUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const match = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(value.trim());
  if (!match) return null;
  if (match[1].length > BUG_SCREENSHOT_MAX_CHARS) return null;
  return match[1];
}

export function sanitizeBugReport(input: BugReportInput, fallback: { sessionId: string; version: string; commit: string }): StoredBugReport {
  const position = {
    x: num(input.position?.x) ?? 0,
    y: num(input.position?.y) ?? 0,
    z: num(input.position?.z) ?? 0,
  };
  const landmark = input.nearestLandmark && typeof input.nearestLandmark === "object"
    ? {
        id: text(input.nearestLandmark.id, 80),
        name: text(input.nearestLandmark.name, 80),
        distance: num(input.nearestLandmark.distance) ?? 0,
      }
    : null;
  const nearby = Array.isArray(input.nearby) ? input.nearby.slice(0, 40).flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const x = num(item.x);
    const y = num(item.y);
    const z = num(item.z);
    const distance = num(item.distance);
    if (x == null || y == null || z == null || distance == null) return [];
    return [{
      id: text(item.id, 80),
      name: text(item.name, 80) || text(item.id, 80),
      kind: text(item.kind, 40) || "object",
      x, y, z, distance,
    }];
  }) : [];
  const logs = Array.isArray(input.console) ? input.console.slice(-BUG_CONSOLE_LIMIT).flatMap((item) => {
    if (!item || (item.level !== "error" && item.level !== "warn")) return [];
    const message = text(item.message, 400);
    if (!message) return [];
    return [{ level: item.level, message, at: text(item.at, 40) || new Date().toISOString() }];
  }) : [];
  const ui = input.ui && typeof input.ui === "object" && !Array.isArray(input.ui) ? input.ui : {};
  return {
    id: "",
    timestamp: text(input.capturedAt, 40) || new Date().toISOString(),
    sessionId: text(input.sessionId, 80) || fallback.sessionId,
    description: text(input.description, 280),
    worldId: text(input.worldId, 80),
    worldName: text(input.worldName, 80),
    position,
    yaw: num(input.yaw) ?? 0,
    pitch: num(input.pitch) ?? 0,
    nearestLandmark: landmark && landmark.name ? landmark : null,
    timeOfDay: num(input.timeOfDay),
    clock: text(input.clock, 16),
    weather: text(input.weather, 40),
    device: text(input.device, 40),
    mode: text(input.mode, 24),
    vr: input.vr && typeof input.vr === "object" ? {
      presenting: Boolean(input.vr.presenting),
      headset: pose(input.vr.headset),
      leftController: pose(input.vr.leftController),
      rightController: pose(input.vr.rightController),
    } : null,
    fps: num(input.fps),
    frameMs: num(input.frameMs),
    drawCalls: num(input.drawCalls),
    triangles: num(input.triangles),
    version: text(input.version, 24) || fallback.version,
    commit: text(input.commit, 64) || fallback.commit,
    ui,
    nearby,
    console: logs,
    screenshotJpeg: jpegFromDataUrl(input.imageDataUrl),
    screenshotWidth: null,
  };
}

export function bugReportSummary(report: StoredBugReport) {
  return {
    id: report.id,
    timestamp: report.timestamp,
    sessionId: report.sessionId,
    description: report.description,
    worldId: report.worldId,
    worldName: report.worldName,
    position: report.position,
    device: report.device,
    mode: report.mode,
    weather: report.weather,
    hasScreenshot: Boolean(report.screenshotJpeg),
  };
}

export function publicBugReport(report: StoredBugReport) {
  const { screenshotJpeg, ...rest } = report;
  return { ...rest, hasScreenshot: Boolean(screenshotJpeg) };
}
