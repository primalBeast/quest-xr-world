import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

mkdirSync("/opt/cursor/artifacts", { recursive: true });

async function runViewport(browser, name, viewport) {
  const errors = [];
  const page = await browser.newPage({ viewport });
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(`console: ${msg.text()}`);
  });
  await page.goto("http://127.0.0.1:3000", { waitUntil: "networkidle" });
  await page.evaluate(async () => {
    await fetch("/api/session", { credentials: "include" });
    await fetch("/api/prefs", {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ rig: { mode: "first", azimuth: 0.12, elevation: 0.28, shoulder: 0.55, distance: 4.2 } }),
    });
  });
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(1800);
  const version = await page.locator("#version-badge").textContent();
  if (!version?.includes("0.4.0")) errors.push(`version badge was ${version}`);
  const sample = await page.evaluate(() => {
    const canvas = document.querySelector("#scene");
    const gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
    if (!gl) return { ok: false, reason: "no webgl" };
    const w = canvas.width;
    const h = canvas.height;
    const points = [
      [0.5, 0.35],
      [0.5, 0.55],
      [0.35, 0.7],
      [0.65, 0.7],
    ];
    const samples = points.map(([px, py]) => {
      const data = new Uint8Array(4);
      gl.readPixels(Math.floor(w * px), Math.floor(h * py), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, data);
      return [...data];
    });
    return { ok: true, samples, w, h };
  });
  if (!sample.ok) errors.push(sample.reason);
  const unique = new Set((sample.samples ?? []).map((item) => item.slice(0, 3).join(",")));
  const allBlue = (sample.samples ?? []).every(([r, g, b]) => b > 140 && r < 140 && g < 180 && b > r + 20 && b > g);
  if (unique.size < 2 || allBlue) errors.push(`${name} initial view looks like a flat blue screen: ${JSON.stringify(sample.samples)}`);
  await page.screenshot({ path: `/opt/cursor/artifacts/${name}_island_load.png` });

  if (name === "desktop") {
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
  if (name === "desktop") {
    const mapOpen = await page.evaluate(() => document.body.classList.contains("map-open"));
    if (!mapOpen) await page.click("#btn-map");
    await page.waitForTimeout(300);
    await page.screenshot({ path: "/opt/cursor/artifacts/desktop_jump_map.png" });
    await page.click('button[data-map="terrain"]');
    await page.click("#mode-toggle");
    await page.click("#mode-toggle");
  }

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
