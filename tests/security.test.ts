import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { developmentMode, isConfiguredOwner, mcpAuthorized } from "../src/server/auth.ts";
import { openSqlite } from "../src/server/sqlite.ts";
import { openWorld } from "../src/server/world.ts";

function tempWorld() {
  const dir = mkdtempSync(join(tmpdir(), "qxr-sec-"));
  return openWorld(openSqlite(join(dir, "world.sqlite")));
}

async function waitFor(url: string): Promise<void> {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(url);
      if (res.ok || res.status === 401 || res.status === 503) return;
    } catch {
      // server still starting
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(`server did not start: ${url}`);
}

async function waitUntilDown(url: string): Promise<void> {
  for (let i = 0; i < 40; i++) {
    try {
      await fetch(url);
    } catch {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`server did not stop: ${url}`);
}

describe("owner and mcp locks", () => {
  it("does not let a random first visitor claim owner", () => {
    const world = tempWorld();
    expect(world.resolveRole("visitor-9", null, true, false)).toBe("visitor");
    expect(world.ownerSub).toBe("");
    expect(isConfiguredOwner({ verified: true, sub: "user:other", email: "other@example.com" })).toBe(false);
    expect(isConfiguredOwner({ verified: true, sub: "user:other", email: "owner@example.com" })).toBe(false);
  });

  it("treats unset NODE_ENV as production mode", () => {
    const previous = process.env.NODE_ENV;
    delete process.env.NODE_ENV;
    expect(developmentMode()).toBe(false);
    process.env.NODE_ENV = "development";
    expect(developmentMode()).toBe(true);
    if (previous == null) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous;
  });

  it("rejects missing or wrong MCP bearer tokens", () => {
    const previous = process.env.MCP_BEARER_TOKEN;
    process.env.MCP_BEARER_TOKEN = "correct-token";
    expect(mcpAuthorized({ headers: {} } as never)).toBe(false);
    expect(mcpAuthorized({ headers: { authorization: "Bearer wrong-token" } } as never)).toBe(false);
    expect(mcpAuthorized({ headers: { authorization: "Bearer correct-token" } } as never)).toBe(true);
    delete process.env.MCP_BEARER_TOKEN;
    expect(mcpAuthorized({ headers: { authorization: "Bearer correct-token" } } as never)).toBe(false);
    if (previous == null) delete process.env.MCP_BEARER_TOKEN;
    else process.env.MCP_BEARER_TOKEN = previous;
  });
});

describe("live server locks", () => {
  let child: ChildProcess | undefined;

  afterAll(() => {
    child?.kill("SIGTERM");
  });

  it("rejects cobuilder invite minting and MCP calls without the bearer token", async () => {
    const port = 3451 + Math.floor(Math.random() * 40);
    child = spawn("npx", ["tsx", "src/server/index.ts"], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        NODE_ENV: "production",
        PORT: String(port),
        HOST: "127.0.0.1",
        MCP_BEARER_TOKEN: "test-mcp-token",
        OWNER_EMAIL: "dev@example.com",
        WORLD_SQLITE_PATH: join(mkdtempSync(join(tmpdir(), "qxr-live-")), "world.sqlite"),
      },
      stdio: "ignore",
    });
    await waitFor(`http://127.0.0.1:${port}/api/version`);
    const health = await fetch(`http://127.0.0.1:${port}/api/health`).then((res) => res.json()) as { version?: string };
    expect(health.version).toBe("0.5.53");

    const missing = await fetch(`http://127.0.0.1:${port}/mcp`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }),
    });
    expect(missing.status).toBe(401);

    const wrong = await fetch(`http://127.0.0.1:${port}/mcp`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer nope" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }),
    });
    expect(wrong.status).toBe(401);

    const ownerSession = await fetch(`http://127.0.0.1:${port}/api/session`);
    const ownerCookie = (ownerSession.headers.get("set-cookie") ?? "").split(";")[0];
    expect(ownerCookie.startsWith("qxr_session=")).toBe(true);
    const tokenGone = await fetch(`http://127.0.0.1:${port}/api/mcp-token`, { headers: { cookie: ownerCookie } });
    expect(tokenGone.status).toBe(404);
    const tokenGoneBody = await tokenGone.text();
    expect(tokenGoneBody).not.toContain("test-mcp-token");
    const publicBodies = await Promise.all([
      fetch(`http://127.0.0.1:${port}/api/mcp-info`).then((res) => res.text()),
      fetch(`http://127.0.0.1:${port}/api/health`).then((res) => res.text()),
      fetch(`http://127.0.0.1:${port}/api/version`).then((res) => res.text()),
      fetch(`http://127.0.0.1:${port}/api/session`, { headers: { cookie: ownerCookie } }).then((res) => res.text()),
      fetch(`http://127.0.0.1:${port}/api/release-notes`).then((res) => res.text()),
      fetch(`http://127.0.0.1:${port}/`).then((res) => res.text()),
    ]);
    for (const body of publicBodies) expect(body).not.toContain("test-mcp-token");
    const invite = await fetch(`http://127.0.0.1:${port}/api/invites`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie: ownerCookie },
      body: JSON.stringify({ role: "cobuilder" }),
    });
    expect(invite.status).toBe(200);
    const inviteBody = await invite.json() as { token: string };

    const cobuilderSession = await fetch(`http://127.0.0.1:${port}/api/session?invite=${encodeURIComponent(inviteBody.token)}`);
    const cobuilder = await cobuilderSession.json() as { role: string };
    expect(cobuilder.role).toBe("cobuilder");
    const cobuilderCookie = (cobuilderSession.headers.get("set-cookie") ?? "").split(";")[0];
    const denied = await fetch(`http://127.0.0.1:${port}/api/invites`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie: cobuilderCookie },
      body: JSON.stringify({ role: "cobuilder" }),
    });
    expect(denied.status).toBe(403);

    const listed = await fetch(`http://127.0.0.1:${port}/api/worlds`, { headers: { cookie: cobuilderCookie } });
    expect(listed.status).toBe(200);
    const worlds = await listed.json() as { activeId: string };
    const blockedDelete = await fetch(`http://127.0.0.1:${port}/api/worlds/delete`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie: cobuilderCookie },
      body: JSON.stringify({ id: worlds.activeId }),
    });
    expect(blockedDelete.status).toBe(403);

    const visitorInvite = await fetch(`http://127.0.0.1:${port}/api/invites`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie: ownerCookie },
      body: JSON.stringify({ role: "visitor" }),
    });
    const visitorToken = (await visitorInvite.json() as { token: string }).token;
    const visitorSession = await fetch(`http://127.0.0.1:${port}/api/session?invite=${encodeURIComponent(visitorToken)}`);
    const visitorCookie = (visitorSession.headers.get("set-cookie") ?? "").split(";")[0];
    const visitorWorlds = await fetch(`http://127.0.0.1:${port}/api/worlds`, { headers: { cookie: visitorCookie } });
    expect(visitorWorlds.status).toBe(403);
    const preset=(name:string)=>fetch(`http://127.0.0.1:${port}/api/play/preset?destination=${name}`,
      {headers:{cookie:visitorCookie}});
    expect((await preset("private-save")).status).toBe(400);
    expect((await preset("starter-island&saved=1")).status).toBe(403);
    for (const name of ["object-mall","starter-island"]) {
      const scene = await (await preset(name)).json() as import("../src/shared/schema.ts").WorldState;
      expect(scene.worldId).toBe("play-"+name);
      expect(scene.landmarks.some(mark=>mark.id==="spawn-portal")).toBe(true);
      expect(scene.objects.length).toBeGreaterThan(10);
      expect(scene.buildRequests).toEqual([]);
    }
    const travel=(cookie:string,from:string,destination:string,carry:unknown[]=[])=>fetch(`http://127.0.0.1:${port}/api/worlds/travel`,{
      method:"POST",headers:{"content-type":"application/json",cookie},body:JSON.stringify({from,destination,carry})
    });
    for (const cookie of [visitorCookie,cobuilderCookie]) {
      expect((await travel(cookie,worlds.activeId,"object-mall")).status).toBe(403);
    }
    const mall=await travel(ownerCookie,worlds.activeId,"object-mall");
    expect(mall.status).toBe(200);
    const entered=await mall.json() as {worldId:string,worldName:string};
    expect(entered.worldName).toBe("Object Mall");
    const preview=await fetch(`http://127.0.0.1:${port}/api/play/preset?destination=starter-island&saved=1`,{headers:{cookie:ownerCookie}});
    expect(await preview.json()).toMatchObject({worldId:worlds.activeId,buildRequests:[]});
    const item={id:"exhibit-starlight-stag",offset:{x:1,y:2,z:4},rotation:{x:0,y:0,z:0,w:1}};
    const back=await travel(ownerCookie,entered.worldId,"starter-island",[item]);
    const received=await back.json() as {worldId:string,objects:{id:string}[]};
    expect(received.worldId).toBe(worlds.activeId);
    expect(received.objects.filter(o=>o.id===item.id)).toHaveLength(1);
    const staleMove=await fetch(`http://127.0.0.1:${port}/api/objects/move`,{
      method:"POST",headers:{"content-type":"application/json",cookie:ownerCookie},
      body:JSON.stringify({worldId:entered.worldId,id:item.id,position:{x:0,y:0,z:0}})
    });
    expect(staleMove.status).toBe(400);
    const open=await fetch(`http://127.0.0.1:${port}/api/worlds/open`,{
      method:"POST",headers:{"content-type":"application/json",cookie:ownerCookie},body:JSON.stringify({id:entered.worldId})
    });
    const revisited=await open.json() as {worldId:string,objects:{id:string}[]};
    expect(revisited.worldId).toBe(entered.worldId);
    expect(revisited.objects.some(o=>o.id===item.id)).toBe(false);
    expect((await travel(ownerCookie,entered.worldId,"starter-island")).status).toBe(200);
    await fetch(`http://127.0.0.1:${port}/api/pose`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie: ownerCookie },
      body: JSON.stringify({ x: 4, y: 6, z: 10, yaw: 0, fx: 0, fz: 1 }),
    });
    const visitorPose = await fetch(`http://127.0.0.1:${port}/api/pose`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie: visitorCookie },
      body: JSON.stringify({ x: 40, y: 6, z: 40, yaw: 0, fx: 0, fz: 1, clientId: "visitor-pose" }),
    });
    expect(visitorPose.status).toBe(200);
    const pose = await fetch(`http://127.0.0.1:${port}/mcp`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer test-mcp-token" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "get_player_pose", arguments: {} } }),
    }).then((res) => res.json()) as { result?: { structuredContent?: { x?: number }; content?: Array<{ text?: string }> } };
    const poseBody = pose.result?.structuredContent ?? JSON.parse(pose.result?.content?.[0]?.text ?? "{}");
    expect(poseBody.x).toBeCloseTo(40);
    const unsigned = await fetch(`http://127.0.0.1:${port}/api/pose`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ x: 9, y: 6, z: 12, yaw: 0, fx: 0, fz: 1, mode: "vr", clientId: "quest-unsigned" }),
    });
    expect(unsigned.status).toBe(200);
    await new Promise((resolve) => setTimeout(resolve, 250));
    const desktop = await fetch(`http://127.0.0.1:${port}/api/pose`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie: ownerCookie },
      body: JSON.stringify({ x: 1, y: 6, z: 1, yaw: 0, fx: 0, fz: 1, mode: "building" }),
    });
    expect(desktop.status).toBe(200);
    const live = await fetch(`http://127.0.0.1:${port}/mcp`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer test-mcp-token" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "get_player_pose", arguments: {} } }),
    }).then((res) => res.json()) as { result?: { structuredContent?: { x?: number; connected?: boolean } } };
    expect(live.result?.structuredContent?.connected).toBe(true);
    expect(live.result?.structuredContent?.x).toBeCloseTo(9);
  }, 20000);

  it("does not spend an invite for an unsigned visitor", async () => {
    const sqlite = join(mkdtempSync(join(tmpdir(), "qxr-invite-")), "world.sqlite");
    const port = 3520 + Math.floor(Math.random() * 40);
    const start = (extra: Record<string, string> = {}) => spawn("npx", ["tsx", "src/server/index.ts"], {
      cwd: process.cwd(),
      detached: true,
      env: {
        ...process.env,
        NODE_ENV: "production",
        PORT: String(port),
        HOST: "127.0.0.1",
        MCP_BEARER_TOKEN: "test-mcp-token",
        OWNER_EMAIL: "dev@example.com",
        WORLD_SQLITE_PATH: sqlite,
        ...extra,
      },
      stdio: "ignore",
    });
    const stop = (child: ChildProcess) => {
      if (!child.pid) return;
      try {
        process.kill(-child.pid, "SIGTERM");
      } catch {
        child.kill("SIGTERM");
      }
    };
    let server = start();
    try {
      await waitFor(`http://127.0.0.1:${port}/api/version`);
      const ownerSession = await fetch(`http://127.0.0.1:${port}/api/session`);
      const ownerCookie = (ownerSession.headers.get("set-cookie") ?? "").split(";")[0];
      const invite = await fetch(`http://127.0.0.1:${port}/api/invites`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie: ownerCookie },
        body: JSON.stringify({ role: "cobuilder" }),
      });
      expect(invite.status).toBe(200);
      const token = (await invite.json() as { token: string }).token;
      stop(server);
      await waitUntilDown(`http://127.0.0.1:${port}/api/version`);

      server = start({ VERCEL: "1" });
      await waitFor(`http://127.0.0.1:${port}/api/version`);
      for (let i = 0; i < 3; i++) {
        const unsigned = await fetch(`http://127.0.0.1:${port}/api/session?invite=${encodeURIComponent(token)}`);
        const body = await unsigned.json() as { role: string };
        expect(body.role).toBe("visitor");
      }
      stop(server);
      await waitUntilDown(`http://127.0.0.1:${port}/api/version`);

      server = start();
      await waitFor(`http://127.0.0.1:${port}/api/version`);
      const again = await fetch(`http://127.0.0.1:${port}/api/session`);
      const againCookie = (again.headers.get("set-cookie") ?? "").split(";")[0];
      const listed = await fetch(`http://127.0.0.1:${port}/api/invites`, { headers: { cookie: againCookie } });
      const invites = await listed.json() as { invites: Array<{ token: string; uses: number }> };
      expect(invites.invites.find((entry) => entry.token === token)?.uses).toBe(0);
      const redeemed = await fetch(`http://127.0.0.1:${port}/api/session?invite=${encodeURIComponent(token)}`);
      expect((await redeemed.json() as { role: string }).role).toBe("cobuilder");
      const after = await fetch(`http://127.0.0.1:${port}/api/invites`, { headers: { cookie: againCookie } });
      const afterInvites = await after.json() as { invites: Array<{ token: string; uses: number }> };
      expect(afterInvites.invites.find((entry) => entry.token === token)?.uses).toBe(1);
    } finally {
      stop(server);
    }
  }, 30000);

  it("serves production assets when NODE_ENV is unset", async () => {
    const port = 3492 + Math.floor(Math.random() * 40);
    const prod = spawn("npx", ["tsx", "src/server/index.ts"], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        NODE_ENV: "",
        PORT: String(port),
        HOST: "127.0.0.1",
        MCP_BEARER_TOKEN: "test-mcp-token",
        WORLD_SQLITE_PATH: join(mkdtempSync(join(tmpdir(), "qxr-prod-")), "world.sqlite"),
      },
      stdio: "ignore",
    });
    try {
      await waitFor(`http://127.0.0.1:${port}/api/version`);
      const page = await fetch(`http://127.0.0.1:${port}/`);
      const html = await page.text();
      expect(html).not.toContain("/@vite/client");
      expect(html).toContain("/assets/");
    } finally {
      prod.kill("SIGTERM");
    }
  }, 20000);
});
