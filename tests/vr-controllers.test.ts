import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  bindVrControllerInput,
  defaultVrControllerConfig,
  listVrControllerActions,
  traceTeleportArc,
  teleportLaunchSpeed,
} from "../src/shared/vrControllerConfig.ts";
import { callTool, MCP_TOOLS } from "../src/server/mcp.ts";
import { openSqlite } from "../src/server/sqlite.ts";
import { openWorld } from "../src/server/world.ts";

describe("vr controller config", () => {
  it("defaults right A to teleport and left stick to move", () => {
    const config = defaultVrControllerConfig();
    expect(config.left.thumbstick).toBe("move");
    expect(config.right.thumbstick).toBe("snap_turn");
    expect(config.right.a_button).toBe("teleport");
    expect(config.right.trigger).toBe("interact_select");
    expect(config.left.y_button).toBe("toggle_menu");
    expect(listVrControllerActions().actions.map((item) => item.id)).toContain("teleport");
  });

  it("rebinding rejects a right-only button on the left hand", () => {
    expect(() => bindVrControllerInput(defaultVrControllerConfig(), "left", "a_button", "teleport")).toThrow(/not available/);
    const next = bindVrControllerInput(defaultVrControllerConfig(), "right", "b_button", "toggle_menu");
    expect(next.right.b_button).toBe("toggle_menu");
  });

  it("extends the teleport landing farther when the controller pitches up", () => {
    const out = new Float32Array(64 * 3);
    const ground = () => 0;
    const down = traceTeleportArc(0, 1.4, 0, 0, -0.35, -1, 52, ground, out);
    const up = traceTeleportArc(0, 1.4, 0, 0, 0.55, -1, 52, ground, out);
    expect(teleportLaunchSpeed(0.55, 52)).toBeGreaterThan(teleportLaunchSpeed(-0.35, 52));
    expect(down.hit).toBe(true);
    expect(up.hit).toBe(true);
    expect(Math.hypot(up.x, up.z)).toBeGreaterThan(Math.hypot(down.x, down.z) + 4);
    expect(Math.hypot(up.x, up.z)).toBeLessThanOrEqual(52.01);
  });
});

describe("vr controller MCP tools", () => {
  it("lists the live controller tools", () => {
    expect(MCP_TOOLS.map((tool) => tool.name)).toEqual(expect.arrayContaining([
      "get_vr_controller_config",
      "list_vr_controller_actions",
      "set_vr_controller_binding",
      "update_vr_controller_config",
      "reset_vr_controller_config",
    ]));
  });

  it("returns hook results for controller config tools", async () => {
    const dir = mkdtempSync(join(tmpdir(), "qxr-vr-"));
    const world = openWorld(openSqlite(join(dir, "world.sqlite")));
    let config = defaultVrControllerConfig();
    const result = await callTool(world, "set_vr_controller_binding", { hand: "right", input: "b_button", action: "fly_up" }, {
      setVrBinding: (hand, input, action) => {
        config = bindVrControllerInput(config, hand, input, action);
        return config;
      },
    });
    expect(result.structuredContent).toMatchObject({ right: { b_button: "fly_up" } });
  });
});

async function waitFor(url: string): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < 15000) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // server still starting
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(`timed out waiting for ${url}`);
}

describe("live vr controller sync", () => {
  it("persists a binding change and serves it without exposing secrets", async () => {
    const port = 3600 + Math.floor(Math.random() * 40);
    const child: ChildProcess = spawn("npx", ["tsx", "src/server/index.ts"], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        NODE_ENV: "production",
        PORT: String(port),
        HOST: "127.0.0.1",
        MCP_BEARER_TOKEN: "vr-token",
        WORLD_SQLITE_PATH: join(mkdtempSync(join(tmpdir(), "qxr-vr-live-")), "world.sqlite"),
      },
      stdio: "ignore",
    });
    try {
      await waitFor(`http://127.0.0.1:${port}/api/version`);
      const initial = await fetch(`http://127.0.0.1:${port}/api/vr-controller-config`).then((res) => res.json()) as { right?: { a_button?: string } };
      expect(initial.right?.a_button).toBe("teleport");
      const changed = await fetch(`http://127.0.0.1:${port}/mcp`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: "Bearer vr-token" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name: "set_vr_controller_binding", arguments: { hand: "right", input: "b_button", action: "toggle_menu" } },
        }),
      }).then((res) => res.json()) as { result?: { structuredContent?: { right?: { b_button?: string } } } };
      expect(changed.result?.structuredContent?.right?.b_button).toBe("toggle_menu");
      const live = await fetch(`http://127.0.0.1:${port}/api/vr-controller-config`).then((res) => res.text());
      expect(live).toContain("toggle_menu");
      expect(live).not.toContain("vr-token");
      const tokenGone = await fetch(`http://127.0.0.1:${port}/api/mcp-token`);
      expect(tokenGone.status).toBe(404);
    } finally {
      child.kill("SIGTERM");
    }
  }, 20000);
});
