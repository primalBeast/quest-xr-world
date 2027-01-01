import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { callTool, MCP_TOOLS } from "../src/server/mcp.ts";
import { openWorld } from "../src/server/world.ts";
import { createMemoryStore } from "../src/server/store.ts";
import { startServer, stopServer } from "./testServer.ts";

const JPEG = "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxD/2wBDAAgBAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxD/2wBDAgAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxD/2gAMAwEAAhEDEQA/AP///9j/4A==";

async function mcp(port: number, name: string, args: Record<string, unknown> = {}) {
  const res = await fetch(`http://127.0.0.1:${port}/mcp`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer bug-token" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
  });
  return await res.json() as {
    result?: { content?: Array<{ type?: string; text?: string; data?: string; mimeType?: string }>; structuredContent?: Record<string, unknown> };
    error?: { message?: string };
  };
}

describe("bug report tools", () => {
  it("lists the bug report tools", () => {
    const names = MCP_TOOLS.map((tool) => tool.name);
    expect(names).toEqual(expect.arrayContaining(["report_bug", "list_bug_reports", "get_bug_report"]));
    const report = MCP_TOOLS.find((tool) => tool.name === "report_bug");
    expect(report?.inputSchema).toMatchObject({ properties: { description: { type: "string" }, sessionId: { type: "string" } } });
  });

  it("returns a clear error when no live session is connected", async () => {
    const world = openWorld(createMemoryStore());
    await expect(callTool(world, "report_bug", {}, {
      reportBug: async () => { throw new Error("No live session is connected"); },
    })).rejects.toThrow("No live session is connected");
  });

  it("captures a live unsigned session, then lists and returns the saved report", async () => {
    const sqlite = join(mkdtempSync(join(tmpdir(), "qxr-bug-")), "world.sqlite");
    const { child, port } = await startServer(sqlite, "bug-token", { BUG_REPORT_TIMEOUT_MS: "4000" });
    try {
      const missing = await mcp(port, "report_bug", { description: "nobody home" });
      expect(missing.error?.message).toBe("No live session is connected");

      const session = await fetch(`http://127.0.0.1:${port}/api/session`);
      const cookie = (session.headers.get("set-cookie") ?? "").split(";")[0];
      const clientId = "quest_visitor_1";
      const poseBody = {
        x: 12, y: 4, z: -8, yaw: 1.2, fx: 0, fz: -1, mode: "vr",
        clientId, device: "Quest 3", worldId: "middle-earth", name: "Quest 3",
      };
      const pose = await fetch(`http://127.0.0.1:${port}/api/pose`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify(poseBody),
      });
      expect(pose.status).toBe(200);

      const pending = mcp(port, "report_bug", { description: "ground turned white", sessionId: clientId });
      let requestId = "";
      for (let i = 0; i < 20 && !requestId; i += 1) {
        await new Promise((resolve) => setTimeout(resolve, 50));
        const poll = await fetch(`http://127.0.0.1:${port}/api/pose`, {
          method: "POST",
          headers: { "content-type": "application/json", cookie },
          body: JSON.stringify(poseBody),
        });
        if (poll.status === 429) continue;
        const body = await poll.json() as { bugReport?: { requestId?: string; description?: string } | null };
        if (body.bugReport?.requestId) {
          requestId = body.bugReport.requestId;
          expect(body.bugReport.description).toBe("ground turned white");
        }
      }
      expect(requestId).toMatch(/^bugreq_/);

      const leaked = await fetch(`http://127.0.0.1:${port}/api/revision?clientId=${encodeURIComponent(clientId)}`);
      const leakedBody = await leaked.json() as { bugReport?: { requestId?: string } | null };
      expect(leakedBody.bugReport ?? null).toBeNull();
      const stranger = await fetch(`http://127.0.0.1:${port}/api/session`);
      const strangerCookie = (stranger.headers.get("set-cookie") ?? "").split(";")[0];
      const stolen = await fetch(`http://127.0.0.1:${port}/api/pose`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie: strangerCookie },
        body: JSON.stringify(poseBody),
      });
      if (stolen.status !== 429) {
        const stolenBody = await stolen.json() as { bugReport?: { requestId?: string } | null };
        expect(stolenBody.bugReport ?? null).toBeNull();
      }
      const forged = await fetch(`http://127.0.0.1:${port}/api/bug-report`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ requestId, sessionId: clientId, description: "forged" }),
      });
      expect(forged.status).toBe(401);

      const submitted = await fetch(`http://127.0.0.1:${port}/api/bug-report`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify({
          requestId,
          sessionId: clientId,
          worldId: "middle-earth",
          worldName: "Middle-earth",
          position: { x: 12, y: 4, z: -8 },
          yaw: 1.2,
          pitch: -0.1,
          nearestLandmark: { id: "shire", name: "The Shire", distance: 18.5 },
          timeOfDay: 16.5,
          clock: "16:30",
          weather: "Snow flurry",
          device: "Quest 3",
          mode: "vr",
          vr: { presenting: true, headset: { x: 12, y: 5.6, z: -8, qw: 1 } },
          fps: 71.5,
          frameMs: 14,
          drawCalls: 120,
          triangles: 44000,
          version: "0.6.26",
          ui: { vrMenu: { open: true, page: "main" } },
          nearby: [{ id: "hobbit-1", name: "Hobbit", kind: "npc", x: 14, y: 4, z: -8, distance: 2 }],
          console: [{ level: "warn", message: "texture retry", at: "2026-12-30T00:00:00.000Z" }],
          imageDataUrl: `data:image/jpeg;base64,${JPEG}`,
        }),
      });
      expect(submitted.status).toBe(200);

      const captured = await pending;
      expect(captured.error).toBeUndefined();
      const text = JSON.parse(captured.result?.content?.[0]?.text ?? "{}") as Record<string, unknown>;
      expect(text.sessionId).toBe(clientId);
      expect(text.description).toBe("ground turned white");
      expect(text.device).toBe("Quest 3");
      expect(text.mode).toBe("vr");
      expect(text.weather).toBe("Snow flurry");
      expect(text.hasScreenshot).toBe(true);
      expect(text.version).toBe("0.6.39");
      expect(typeof text.commit).toBe("string");
      expect(captured.result?.content?.[1]).toMatchObject({ type: "image", mimeType: "image/jpeg", data: JPEG });

      const listed = await mcp(port, "list_bug_reports");
      const summary = JSON.parse(listed.result?.content?.[0]?.text ?? "{}") as { count: number; reports: Array<{ id: string }> };
      expect(summary.count).toBe(1);
      const id = summary.reports[0]?.id ?? "";
      const fetched = await mcp(port, "get_bug_report", { id });
      const full = JSON.parse(fetched.result?.content?.[0]?.text ?? "{}") as { id: string; nearby: unknown[] };
      expect(full.id).toBe(id);
      expect(full.nearby).toHaveLength(1);
      expect(fetched.result?.content?.[1]?.type).toBe("image");
    } finally {
      await stopServer(child);
    }
  });
});
