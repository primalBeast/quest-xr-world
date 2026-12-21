import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

mkdirSync("/opt/cursor/artifacts", { recursive: true });

const errors = [];
const browser = await chromium.launch({
  headless: true,
  args: ["--use-gl=angle", "--enable-webgl", "--ignore-gpu-blocklist"],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
page.on("console", (msg) => {
  if (msg.type() === "error") errors.push(`console: ${msg.text()}`);
});

await page.goto("http://127.0.0.1:3000", { waitUntil: "networkidle" });
await page.waitForTimeout(1500);

const canvas = page.locator("#scene");
await canvas.waitFor();
const version = await page.locator("#version-badge").textContent();
if (!version?.includes("0.1.0")) errors.push(`version badge was ${version}`);

const pixels = await page.evaluate(() => {
  const canvas = document.querySelector("#scene");
  const gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
  if (!gl) return { ok: false, reason: "no webgl" };
  const w = canvas.width;
  const h = canvas.height;
  const data = new Uint8Array(4);
  gl.readPixels(Math.floor(w / 2), Math.floor(h / 2), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, data);
  return { ok: true, sample: [...data], w, h };
});
if (!pixels.ok) errors.push(pixels.reason);

await page.screenshot({ path: "/opt/cursor/artifacts/building_mode_satellite.png", fullPage: true });

await page.click('button[data-map="terrain"]');
await page.waitForTimeout(400);
await page.screenshot({ path: "/opt/cursor/artifacts/map_terrain_view.png" });

await page.click('button[data-map="street"]');
await page.waitForTimeout(400);
await page.screenshot({ path: "/opt/cursor/artifacts/map_street_view.png" });

await page.click("#mode-toggle");
await page.waitForTimeout(300);
const playing = await page.locator("#status-mode").textContent();
if (playing !== "Playing") errors.push(`expected Playing, got ${playing}`);
await page.screenshot({ path: "/opt/cursor/artifacts/playing_mode.png" });

await page.click("#mode-toggle");
await page.click("#camera-toggle");
await page.waitForTimeout(300);
const cam = await page.locator("#camera-toggle").textContent();
if (!cam?.includes("3rd")) errors.push(`expected 3rd person, got ${cam}`);
await page.locator("#rig-distance").fill("6.5");
await page.screenshot({ path: "/opt/cursor/artifacts/third_person_camera.png" });

await page.click("#btn-notes");
await page.waitForTimeout(200);
const notes = await page.locator("#notes-body").textContent();
if (!notes?.includes("v0.1.0")) errors.push("release notes missing v0.1.0");
await page.screenshot({ path: "/opt/cursor/artifacts/release_notes.png" });
await page.keyboard.press("Escape");

await page.click("#btn-mcp");
await page.waitForTimeout(200);
const mcpUrl = await page.locator("#mcp-url").textContent();
if (!mcpUrl?.includes("/mcp")) errors.push(`mcp url ${mcpUrl}`);
await page.screenshot({ path: "/opt/cursor/artifacts/connect_mcp_panel.png" });

const added = await page.evaluate(async () => {
  const res = await fetch("/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 9,
      method: "tools/call",
      params: { name: "add_object", arguments: { templateId: "lantern", name: "Live MCP Lantern", position: { x: 3.5, y: 4.2, z: 6.1 } } },
    }),
  });
  return res.json();
});
await page.waitForTimeout(800);
const world = await page.evaluate(async () => {
  const res = await fetch("/api/world");
  return res.json();
});
const lantern = world.objects.find((object) => object.name === "Live MCP Lantern");
if (!lantern) errors.push("MCP lantern missing from live world");
if (added?.result?.structuredContent?.position?.x !== 3.5) errors.push("MCP add_object did not return the placed coordinates");

await browser.close();

if (errors.length) {
  console.error(JSON.stringify({ ok: false, errors, pixels }, null, 2));
  process.exit(1);
}
console.log(JSON.stringify({ ok: true, version, pixels, lantern: lantern.position }, null, 2));
