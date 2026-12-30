import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

mkdirSync("/opt/cursor/artifacts", { recursive: true });

async function runViewport(browser, name, viewport) {
  const errors = [];
  const page = await browser.newPage({ viewport, deviceScaleFactor: name === "mobile" ? 3 : 1 });
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  page.on("console", (msg) => {
    if (msg.type() === "error" && !msg.text().includes("429")) errors.push(`console: ${msg.text()}`);
  });
  await page.goto("http://127.0.0.1:3000", { waitUntil: "domcontentloaded" });
  await page.evaluate(async () => {
    await fetch("/api/session", { credentials: "include" });
    await fetch("/api/prefs", {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ rig: { mode: "third", azimuth: 0.12, elevation: 0.28, shoulder: 0.55, distance: 4.2 } }),
    });
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1800);
  const version = await page.locator("#version-badge").textContent();
  if (!version?.includes("0.6.24")) errors.push(`version badge was ${version}`);
  const beforeTime = await page.locator("#sky-time").innerText();
  const beforeWeather = await page.locator("#sky-weather").innerText();
  await page.locator("#random-time svg").click();
  if (await page.locator("#sky-time").innerText() === beforeTime) errors.push("Time control did not change the clock");
  await page.locator("#random-weather svg").click();
  if (await page.locator("#sky-weather").innerText() === beforeWeather) errors.push("Weather control did not change the label");
  const shot = await page.locator("#scene").screenshot({ type: "png" });
  const sample = await page.evaluate(async (b64) => {
    const image = new Image();
    image.src = `data:image/png;base64,${b64}`;
    await image.decode();
    const probe = document.createElement("canvas");
    probe.width = image.width;
    probe.height = image.height;
    const ctx = probe.getContext("2d");
    if (!ctx) return { ok: false, reason: "no 2d context" };
    ctx.drawImage(image, 0, 0);
    const w = probe.width;
    const h = probe.height;
    const points = [
      [0.5, 0.35],
      [0.5, 0.55],
      [0.35, 0.7],
      [0.65, 0.7],
    ];
    const samples = points.map(([px, py]) => [...ctx.getImageData(Math.floor(w * px), Math.floor(h * py), 1, 1).data]);
    return { ok: true, samples, w, h };
  }, shot.toString("base64"));
  if (!sample.ok) errors.push(sample.reason);
  const unique = new Set((sample.samples ?? []).map((item) => item.slice(0, 3).join(",")));
  const allBlue = (sample.samples ?? []).every(([r, g, b]) => b > 140 && r < 140 && g < 180 && b > r + 20 && b > g);
  if (unique.size < 2 || allBlue) errors.push(`${name} initial view looks like a flat blue screen: ${JSON.stringify(sample.samples)}`);
  await page.screenshot({ path: `/opt/cursor/artifacts/${name}_island_load.png` });

  if (name === "desktop") {
    const timeOrigin = await page.evaluate(() => performance.timeOrigin);
    await page.waitForTimeout(400);
    const poseText = await page.locator("#status-pos").textContent();
    const [px, , pz] = String(poseText).split(",").map(Number);
    const spawned = await fetch("http://127.0.0.1:3000/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        ...(process.env.MCP_BEARER_TOKEN ? { authorization: `Bearer ${process.env.MCP_BEARER_TOKEN}` } : {}),
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "spawn_in_front_of_player",
          arguments: {
            name: "Harbor Dragon",
            distance: 5.5,
            facePlayer: true,
            parts: [
              { shape: "capsule", pos: [0, 1.1, 0], rot: [1.57, 0, 0], scale: [1.1, 1.8, 1.1], color: "#3f7a45" },
              { shape: "sphere", pos: [0, 1.55, 1.35], rot: [0, 0, 0], scale: [0.9, 0.75, 1.05], color: "#4d8d4a" },
              { shape: "box", pos: [-1.35, 1.45, 0.1], rot: [0, 0, 0.35], scale: [2.2, 0.08, 1.1], color: "#2f6238", anim: { kind: "wing_flap", speed: 2.4, amp: 0.55, axis: "z" } },
              { shape: "box", pos: [1.35, 1.45, 0.1], rot: [0, 0, -0.35], scale: [2.2, 0.08, 1.1], color: "#2f6238", anim: { kind: "wing_flap", speed: 2.4, amp: 0.55, axis: "z" } },
            ],
          },
        },
      }),
    }).then((res) => res.json());
    const dragon = spawned?.result?.structuredContent;
    if (!dragon?.id) errors.push(`spawn_in_front_of_player failed: ${JSON.stringify(spawned)}`);
    const dist = Math.hypot((dragon?.position?.x ?? 0) - px, (dragon?.position?.z ?? 0) - pz);
    if (!(dist > 4 && dist < 7)) errors.push(`dragon was not placed in front of the player: ${dist}`);
    await page.waitForTimeout(1200);
    const live = await page.evaluate(async () => {
      const world = await fetch("/api/world").then((res) => res.json());
      return { timeOrigin: performance.timeOrigin, dragon: world.objects.find((item) => item.name === "Harbor Dragon") ?? null };
    });
    if (live.timeOrigin !== timeOrigin) errors.push("page reloaded while waiting for the dragon");
    if (!live.dragon) errors.push("dragon did not appear in the live world state");
    await page.screenshot({ path: "/opt/cursor/artifacts/dragon_spawn.png" });
    await page.reload({ waitUntil: "domcontentloaded" });
    const persisted = await page.evaluate(async () => {
      const world = await fetch("/api/world").then((res) => res.json());
      return world.objects.some((item) => item.name === "Harbor Dragon");
    });
    if (!persisted) errors.push("dragon did not persist across reload");
    await page.click("#btn-worlds");
    await page.waitForTimeout(600);
    const cards = await page.locator(".world-card").count();
    if (cards < 1) errors.push("world manager has no cards");
    await page.screenshot({ path: "/opt/cursor/artifacts/world_manager.png" });
    await page.click("#btn-worlds-close");
    await page.click("#btn-close-world");
    await page.waitForTimeout(700);
    const thumb = await page.evaluate(async () => {
      const data = await fetch("/api/worlds").then((res) => res.json());
      return data.worlds.find((item) => item.id === data.activeId)?.thumbnail ?? "";
    });
    if (!String(thumb).startsWith("data:image/")) errors.push("close world did not save a screenshot thumbnail");
    await page.screenshot({ path: "/opt/cursor/artifacts/world_manager_after_close.png" });
    await page.click("#btn-worlds-close");
  }
  if (name === "mobile") {
    await page.click("#btn-worlds");
    await page.waitForTimeout(500);
    await page.screenshot({ path: "/opt/cursor/artifacts/mobile_world_manager.png" });
    await page.click("#btn-worlds-close");
  }
  const mapOpen = await page.evaluate(() => document.body.classList.contains("map-open"));
  if (!mapOpen) await page.click("#btn-map");
  const mapCollapsed = await page.locator("#map-card").evaluate((el) => el.classList.contains("collapsed"));
  if (mapCollapsed) await page.locator('#map-card [data-collapse="map-card"]').click({ force: true });
  await page.waitForTimeout(400);
  const mapPixels = await page.evaluate(() => {
    const map = document.querySelector("#jump-map");
    const ctx = map.getContext("2d");
    const { width, height } = map;
    const data = ctx.getImageData(0, 0, width, height).data;
    let land = 0;
    let water = 0;
    let centerLand = 0;
    let centerTotal = 0;
    for (let y = 0; y < height; y += 2) {
      for (let x = 0; x < width; x += 2) {
        const i = (y * width + x) * 4;
        const r = data[i], g = data[i + 1], b = data[i + 2];
        const blue = b > r + 20 && b > g && b > 80;
        if (blue) water += 1;
        else land += 1;
        if (x > width * 0.35 && x < width * 0.65 && y > height * 0.35 && y < height * 0.65) {
          centerTotal += 1;
          if (!blue) centerLand += 1;
        }
      }
    }
    const total = land + water;
    return { width, height, land, water, landRatio: land / total, centerLandRatio: centerLand / centerTotal };
  });
  if (mapPixels.width < 2 || mapPixels.height < 2) errors.push(`${name} jump map canvas is empty`);
  if (mapPixels.landRatio < 0.15) errors.push(`${name} jump map land ratio too low: ${JSON.stringify(mapPixels)}`);
  if (mapPixels.centerLandRatio < 0.35) errors.push(`${name} island is not centered on the jump map: ${JSON.stringify(mapPixels)}`);
  if (mapPixels.water < 80) errors.push(`${name} jump map is missing ocean: ${JSON.stringify(mapPixels)}`);
  const startup = await page.evaluate(() => ({
    third: document.querySelector("#camera-toggle")?.textContent ?? "",
    mapOpen: document.body.classList.contains("map-open"),
    collapsed: document.querySelector("#map-card")?.classList.contains("collapsed") ?? true,
  }));
  if (!startup.third.includes("1st")) errors.push(`${name} did not start facing The Shire in first person`);
  if (!startup.mapOpen || startup.collapsed) errors.push(`${name} jump map did not expand`);
  const pose = await page.evaluate(async () => {
    const [x, y, z] = document.querySelector("#status-pos").textContent.split(",").map(Number);
    const world = await fetch("/api/world").then((res) => res.json());
    return { x, y, z, water: world.biomeRules.waterLevel, preset: world.biomeRules.preset };
  });
  if (!(pose.y > pose.water + 1)) errors.push(`${name} player is not standing above water: ${JSON.stringify(pose)}`);
  if (pose.preset !== "middle-earth" || pose.x !== -6249 || pose.z !== -2241) errors.push(`${name} active world preset is ${pose.preset}`);
  await page.screenshot({ path: `/opt/cursor/artifacts/${name}_jump_map.png` });
  if (name === "desktop") {
    await page.click('button[data-map="terrain"]');
    await page.click('button[data-map="satellite"]');
    await page.click("#mode-toggle");
    await page.click("#mode-toggle");
  }

  await page.evaluate(() => {
    document.body.classList.remove("map-open");
    document.querySelector("#map-card")?.classList.add("collapsed");
  });
  const cameraLabel = await page.locator("#camera-toggle").textContent();
  if (!cameraLabel?.includes("3rd")) await page.click("#camera-toggle");
  await page.waitForTimeout(500);
  const third = await page.locator("#camera-toggle").textContent();
  if (!third?.includes("3rd")) errors.push(`expected third person, got ${third}`);
  if (viewport.width <= 430) {
    const collapsed = await page.locator("#camera-panel").evaluate((el) => el.classList.contains("collapsed"));
    if (!collapsed) errors.push("mobile third-person panel should start collapsed");
  }
  await page.screenshot({ path: `/opt/cursor/artifacts/${name}_third_person.png` });
  await page.close();
  return { name, errors, sample };
}

const browser = await chromium.launch({
  headless: true,
  args: ["--use-gl=angle", "--enable-webgl", "--ignore-gpu-blocklist"],
});
const results = [];
results.push(await runViewport(browser, "desktop", { width: 1440, height: 900 }));
results.push(await runViewport(browser, "mobile", { width: 390, height: 844 }));
await browser.close();
const errors = results.flatMap((item) => item.errors.map((error) => `${item.name}: ${error}`));
if (errors.length) {
  console.error(JSON.stringify({ ok: false, errors, results }, null, 2));
  process.exit(1);
}
console.log(JSON.stringify({ ok: true, results }, null, 2));
